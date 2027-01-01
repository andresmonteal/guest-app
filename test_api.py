import base64
import json
import os
import sys
import unittest
from unittest.mock import patch

os.environ["GUEST_DB"] = ":memory:"
sys.path.insert(0, "api")
import handler as f
import core
from local import store


class Tests(unittest.TestCase):
    def setUp(self):
        limiter = patch.object(core, "guest_limit", core.GuestLimit())
        limiter.start()
        self.addCleanup(limiter.stop)

    def test_permanent_link(self):
        a, b = self.create(), self.create()
        code = a["code"]
        self.assertRegex(code, r"^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$")
        self.assertNotIn(code, json.dumps(store.get(a["id"])))
        self.request("open", code=code.lower().replace("-", " "))
        old = "A_bc-123" * 3
        store.save(dict(store.get(b["id"]), hash=core.digest(old)))
        self.request("open", code=old)
        self.request("open", **dict(b, code=old))
        self.request("open",403,code=old.lower())
        self.host("revoke", id=a["id"])
        self.request("open",403,code=code)

    def test_throttle(self):
        with patch.object(store, "by_hash", wraps=store.by_hash) as lookup:
            with patch("core.time.monotonic", return_value=1):
                for _ in range(12):
                    self.request("open",403,code="A"*16)
                self.request("submit",429,code="A"*16)
                self.host("list")
                self.assertEqual(lookup.call_count,12)
            with patch("core.time.monotonic", return_value=62):
                self.request("open",403,code="bad")
                self.assertEqual(lookup.call_count,12)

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

    def test_viewer(self):
        booking = self.create()
        roles = ["authenticated", "viewer"]
        self.assertEqual(self.request("list", roles=roles),
                         {"readOnly": True, "bookings": self.host("list")})
        for action in ("create", "renew", "extend", "correct", "group", "revoke", "status", "delete"):
            self.request(action, roles=roles, id=booking["id"], status=403)
        for denied in (["viewer"], ["authenticated", "contributor"]):
            self.request("list", roles=denied, status=403)
        self.assertEqual(self.request("list", roles=roles + ["host"]), self.host("list"))

    def test_date_only_and_guest_validation(self):
        booking = dict(unit="Demo", reference="TEST", expected=2, start="2035-04-01")
        self.host("create", status=400, end=booking["start"], **booking)
        result = self.host("create", end="2035-04-04", **booking)
        b = result["booking"]
        self.assertEqual((b["start"], b["end"]), ("2035-04-01T15:00", "2035-04-04T11:00"))
        auth = dict(id=b["id"], code=result["code"])
        guest = dict(names="Demo", firstSurname="Test", type="Pasaporte", number="0AX",
                     email="demo@example.org", phoneCountry="ES", phone="612 345 678",
                     birthDate="2017-04-01", residenceCountry="ES", residence="Madrid",
                     originCountry="CO", origin="Cali")
        for change in [dict(birthDate="2999-10-01"), dict(phone="+573001234567"),
                       dict(originCountry="XX"), dict(firstSurname="")]:
            self.request("submit", 400, **auth, guests=[dict(guest, **change)], purpose="Otro")
        self.request("submit", 400, **auth, guests=[guest], purpose="unknown")
        self.request("submit", **auth, guests=[guest, dict(guest, number="0AY", birthDate="2017-04-02")],
                     purpose="Otro")
        people = store.get(b["id"])["guests"]
        self.assertEqual([p["minor"] for p in people], [False, True])
        self.assertEqual(people[0]["phone"], "+34612345678")

    def test_completion_and_scoped_reopening(self):
        a = self.create()
        ident = a["id"]
        p = dict(names="Demo", firstSurname="Example", birthDate="2000-01-01", phoneCountry="CO",
                 residenceCountry="CO", originCountry="CO", type="Pasaporte", number="00XY",
                 phone="+573000000000", email="a@example.org", residence="Cali", origin="Pereira")
        group = [dict(p, number=str(i)) for i in range(4)]
        for pair in (group[:2],group[:2],group[2:]):
            self.request("submit", **a, guests=pair, purpose="Otro")
        self.assertFalse(store.get(ident)["hash"])
        self.request("open", 403, **a)
        self.request("submit", 403, **a, guests=group, purpose="Otro")
        self.host("renew", status=409, id=ident)
        self.host("status", id=ident, index=1, key="approved", value=True)
        original = store.get(ident)["guests"]
        key = self.host("correct", id=ident, index=1)["code"]
        token = dict(id=ident,code=key)
        info = self.request("open", **token)
        self.assertEqual(info["expected"], 1)
        self.assertTrue(info["correction"])
        self.assertNotIn("guests", info)
        self.request("submit",400, **token, guests=group)
        self.request("submit",409, **token, guests=[group[0]])
        self.request("submit", **token, guests=[dict(group[1],names="Changed")], index=0)
        self.request("open",403, **token)
        self.request("submit",403, **token, guests=[p])
        people = store.get(ident)["guests"]
        self.assertEqual(people[1]["names"],"Changed")
        self.assertFalse(people[1]["approved"])
        self.assertEqual(people[:1]+people[2:], original[:1]+original[2:])
        self.host("status", status=409, id=ident, index=1, key="approved", value=True)
        # New registration session after the correction window.
        core.guest_limit = core.GuestLimit()
        extra = self.host("extend", id=ident, expected=5)
        self.request("open",403, **a)
        self.request("submit", id=ident, code=extra["code"], guests=[p], purpose="Otro")
        self.assertEqual(len(store.get(ident)["guests"]),5)
        self.assertFalse(store.get(ident)["active"])
        self.request("open",403,id=ident,code=extra["code"])

    def test_group_edit(self):
        a = self.create()
        ident = a["id"]
        p = dict(names="Test", firstSurname="Example", birthDate="2000-01-01", phoneCountry="CO",
                 residenceCountry="CO", originCountry="CO", type="Pasaporte", number="00XY",
                 phone="+573000000000", email="a@example.org", residence="Cali", origin="Pereira")
        self.request("submit", **a, guests=[p,dict(p,number="02")], purpose="Otro")
        self.host("status", id=ident, index=0, key="approved", value=True)
        self.host("status", id=ident, index=1, key="approved", value=True)
        self.assertNotIn("edit", self.request("open", **a, groupEdit=True))
        self.request("group",403,id=ident,limit=4,confirmDisclosure=True)
        self.host("group",status=400,id=ident,limit=4)
        grant = self.host("group",id=ident,limit=4,confirmDisclosure=True)
        key = grant["code"]
        self.request("open",403,**a)
        self.request("open",403,id=self.create()["id"],code=key)
        form = self.request("open",code=key)["edit"]
        rows = form.pop("guests")
        self.assertEqual(len(rows),2)
        self.assertNotIn("approved",rows[0])
        self.assertNotIn("particular",rows[0])
        args = dict(groupEdit=True,code=key,purpose="Salud",plate="ABC123")
        for invalid in [rows[:1],rows*3,[rows[0],rows[0]]]:
            self.request("submit",400,guests=invalid,**args)
        rows[1]["names"]="Edited"
        rows.append(dict(p,number="03",approved=True))
        self.request("submit",guests=rows,**args)
        self.request("open",403,code=key)
        self.request("submit",403,guests=rows,**args)
        b = store.get(ident)
        self.assertEqual([p["approved"] for p in b["guests"]],[True,False,False])
        self.assertEqual(b["expected"],4)
        self.assertEqual(b["plate"],"ABC123")
        self.assertFalse(b["active"])

    def test_group_expiry_and_scope(self):
        a=self.create()
        ident=a["id"]
        legacy=dict(names="Test", surnames="Example", type="CC", number="07", approved=True, particular=True)
        store.save(dict(store.get(ident),expected=1,guests=[legacy],purpose="Turismo"))
        grant=dict(id=ident,limit=2,confirmDisclosure=True)
        code=self.host("group",**grant)["code"]
        b=store.get(ident)
        b["groupEdit"]["until"]="2020-01-01T10:00:00-05:00"
        store.save(b)
        self.request("open",403,code=code)
        self.request("submit",403,code=code)
        code=self.host("group",**grant)["code"]
        self.host("revoke",id=ident)
        self.request("open",403,code=code)
        code=self.host("group",**grant)["code"]
        single=self.host("correct",id=ident,index=0)["code"]
        self.request("open",403,code=code)
        self.assertNotIn("edit", self.request("open",code=single))
        code=self.host("group",**grant)["code"]
        edit=self.request("open",code=code)["edit"]
        self.request("submit",code=code,groupEdit=True,**edit)
        self.assertEqual(store.get(ident)["guests"],[legacy])

    def test_roles(self):
        for action in ["list","create","delete","renew","extend","correct","status","revoke"]:
            self.request(action, 403)
            self.request(action, 403, ["authenticated"])

    def test_isolation_and_deletion(self):
        a, b = self.create(), self.create()
        self.request("open", 403, id=b["id"], code=a["code"])
        p = dict(names="Demo", firstSurname="Example", birthDate="2000-01-01", phoneCountry="CO", residenceCountry="CO", originCountry="CO", type="Pasaporte", number="00XY",
                 phone="+573000000000", email="a@example.org", residence="Cali", origin="Pereira")
        self.request("submit", 400, **a, guests=[dict(p, number=123)], purpose="Turismo y vacaciones")
        self.assertEqual(self.request("submit", **a, guests=[p], purpose="Turismo y vacaciones"), {"ok":True})
        self.assertEqual(set(self.request("open", **a)), {"expected","arrival","today","countries","purposes","correction"})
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
