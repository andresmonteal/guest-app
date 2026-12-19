import base64
import json
import os
from functools import lru_cache

import azure.functions as func
from google.cloud import firestore
from google.api_core.exceptions import Conflict, FailedPrecondition, NotFound
from google.oauth2 import service_account
from core import Problem, handle

app = func.FunctionApp()


class Firestore:
    def __init__(self, client):
        self.bookings = client.collection("bookings")

    def all(self):
        return (doc.to_dict() for doc in self.bookings.stream())

    def get(self, ident):
        doc = self.bookings.document(ident).get()
        if doc.exists:
            return dict(doc.to_dict(), _version=doc.update_time)

    def save(self, b):
        data = dict(b)
        version = data.pop("_version", None)
        ref = self.bookings.document(data["id"])
        try:
            if version is None:
                ref.create(data)
            else:
                ref.update(data, option=firestore.LastUpdateOption(version))
        except (Conflict, FailedPrecondition, NotFound):
            raise Problem(409, "Actualiza e intenta de nuevo.")

    def delete(self, b):
        try:
            self.bookings.document(b["id"]).delete(
                option=firestore.LastUpdateOption(b["_version"]))
        except (Conflict, FailedPrecondition, NotFound):
            raise Problem(409, "Actualiza e intenta de nuevo.")


@lru_cache(maxsize=1)
def storage():
    info = json.loads(os.environ["FIRESTORE_SERVICE_ACCOUNT_JSON"])
    credentials = service_account.Credentials.from_service_account_info(info)
    return Firestore(firestore.Client(project=info["project_id"], credentials=credentials))


def authorized(headers):
    try:
        p = json.loads(base64.b64decode(headers["x-ms-client-principal"]))
        return bool(p["userId"] and "host" in p["userRoles"] and "authenticated" in p["userRoles"])
    except Exception:
        return False


@app.route(route="registration", methods=["POST"], auth_level=func.AuthLevel.ANONYMOUS)
def registration(req: func.HttpRequest):
    try:
        if req.headers.get("content-type", "").split(";")[0] != "application/json" or len(req.get_body()) > 500000:
            raise ValueError()
        status, body = handle(storage(), req.get_json(), authorized(req.headers))
    except ValueError:
        status, body = 400, {"error": "Datos inválidos."}
    except Exception:
        status, body = 503, {"error": "Servicio no disponible."}
    return func.HttpResponse(json.dumps(body), status_code=status, mimetype="application/json",
                             headers={"Cache-Control": "no-store"})
