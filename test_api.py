import base64
import json
import os
import sys
import unittest
from unittest.mock import patch

os.environ["GUEST_DB"] = ":memory:"
sys.path.insert(0, "api")
import function_app as f
from local import store


class Tests(unittest.TestCase):
    def request(self, action, status=200, roles=None, **data):
        headers = {"content-type": "application/json"}
        if roles:
            principal = dict(userId="demo", userRoles=roles)
            headers["x-ms-client-principal"] = base64.b64encode(json.dumps(principal).encode()).decode()
        req = f.func.HttpRequest("POST", "https://example.org/api/registration", headers=headers,
                                 params={}, body=json.dumps(dict(data, action=action)).encode())
        with patch.object(f, "storage", return_value=store):
            response = f.registration(req)
        self.assertEqual(response.status_code, status)
        return json.loads(response.get_body())

    def host(self, action, **data):
        return self.request(action, roles=["authenticated", "host"], **data)

    def create(self):
        r = self.host("create", unit="Demo", reference="ABC", expected=4,
                      start="2035-03-01T14:00", end="2035-03-04T11:00")
        self.assertNotIn("hash", r["booking"])
        return dict(id=r["booking"]["id"], code=r["code"])

    def test_roles(self):
        for action in ["list","create","delete","renew","status","revoke"]:
            self.request(action, 403)
            self.request(action, 403, ["authenticated"])

    def test_isolation_and_deletion(self):
        a, b = self.create(), self.create()
        self.request("open", 403, id=b["id"], code=a["code"])
        p = dict(names="Demo", surnames="Example", type="Pasaporte", number="00XY",
                 phone="+573000000000", email="a@example.org", residence="Cali", origin="Pereira")
        self.request("submit", 400, **a, guests=[dict(p, number=123)], purpose="Viaje")
        self.assertEqual(self.request("submit", **a, guests=[p], purpose="Viaje"), {"ok":True})
        self.assertEqual(self.request("open", **a), {"expected":4})
        self.host("delete", **a)
        self.assertIsNone(store.get(a["id"]))
        self.request("open", 403, **a)
        self.request("open", **b)

    def test_link_lifecycle(self):
        a = self.create()
        self.host("revoke", **a)
        self.request("open", 403, **a)
        new = self.host("renew", **a)
        self.request("open", 403, **a)
        a["code"] = new["code"]
        self.request("open", **a)
        store.save(dict(store.get(a["id"]), end="2020-01-02T10:00"))
        for action in ["open", "submit"]:
            self.request(action, 403, **a)


if __name__ == "__main__":
    unittest.main()
