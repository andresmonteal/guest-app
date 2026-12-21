import json
import os
from functools import lru_cache

from google.auth.transport.requests import AuthorizedSession
from google.oauth2 import service_account
from core import Problem


def encode(value):
    if isinstance(value, dict):
        return {"mapValue": {"fields": {k: encode(v) for k, v in value.items()}}}
    if isinstance(value, list):
        return {"arrayValue": {"values": [encode(v) for v in value]}}
    if isinstance(value, bool):
        return {"booleanValue": value}
    if isinstance(value, int):
        return {"integerValue": str(value)}
    if isinstance(value, str):
        return {"stringValue": value}
    raise ValueError("Unexpected booking field")


def decode(value):
    if "mapValue" in value:
        return {k: decode(v) for k, v in value["mapValue"].get("fields", {}).items()}
    if "arrayValue" in value:
        return [decode(v) for v in value["arrayValue"].get("values", [])]
    if "integerValue" in value:
        return int(value["integerValue"])
    if "booleanValue" in value:
        return value["booleanValue"]
    return value["stringValue"]


class Firestore:
    def __init__(self, session, project):
        self.session = session
        self.url = (f"https://firestore.googleapis.com/v1/projects/{project}"
                    "/databases/(default)/documents/bookings")

    def all(self):
        token = None
        while True:
            response = self.session.get(self.url, params={"pageToken": token}, timeout=15)
            response.raise_for_status()
            page = response.json()
            for doc in page.get("documents", []):
                yield decode({"mapValue": doc})
            token = page.get("nextPageToken")
            if not token:
                break

    def by_hash(self, key):
        query = {
            "from": [{"collectionId": "bookings"}],
            "where": {"fieldFilter": {
                "field": {"fieldPath": "hash"}, "op": "EQUAL",
                "value": {"stringValue": key},
            }},
            "limit": 2,
        }
        url = self.url.rsplit("/", 1)[0] + ":runQuery"
        response = self.session.post(url, json={"structuredQuery": query}, timeout=15)
        response.raise_for_status()
        docs = (item["document"] for item in response.json() if "document" in item)
        return [dict(decode({"mapValue": doc}), _version=doc["updateTime"]) for doc in docs]

    def get(self, ident):
        response = self.session.get(self.url + "/" + ident, timeout=15)
        if response.status_code == 404:
            return None
        response.raise_for_status()
        doc = response.json()
        return dict(decode({"mapValue": doc}), _version=doc["updateTime"])

    def save(self, b):
        self.change(b, "PATCH")

    def delete(self, b):
        self.change(b, "DELETE")

    def change(self, b, method):
        data = dict(b)
        version = data.pop("_version", None)
        condition = ({"currentDocument.updateTime": version} if version else
                     {"currentDocument.exists": "false"})
        body = encode(data)["mapValue"] if method == "PATCH" else None
        response = self.session.request(method, self.url + "/" + b["id"],
                                        params=condition, json=body, timeout=15)
        if response.status_code in (404, 409, 412) or (
                response.status_code == 400 and
                response.json().get("error", {}).get("status") == "FAILED_PRECONDITION"):
            raise Problem(409, "Actualiza e intenta de nuevo.")
        response.raise_for_status()


@lru_cache(maxsize=1)
def storage():
    info = json.loads(os.environ["FIRESTORE_SERVICE_ACCOUNT_JSON"])
    credentials = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/datastore"])
    return Firestore(AuthorizedSession(credentials), info["project_id"])
