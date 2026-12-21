import sys
import unittest
from unittest.mock import Mock

sys.path.insert(0, "api")
from firestore_store import Firestore, Problem


class FirestoreTests(unittest.TestCase):
    def test_writes(self):
        session = Mock()
        store = Firestore(session, "demo")
        data = {"id": "demo", "expected": 4, "guests": [{"number": "00AB", "approved": False}]}
        session.request.return_value.status_code = 200
        store.save(data)
        opts = session.request.call_args.kwargs
        self.assertEqual(opts["params"], {"currentDocument.exists": "false"})
        doc = dict(opts["json"], updateTime="2026-01-01T00:00:00Z")
        session.get.return_value.json.return_value = doc
        session.post.return_value.json.return_value = [{"document":doc}]
        self.assertEqual(store.by_hash("digest")[0]["_version"], doc["updateTime"])
        self.assertTrue(session.post.call_args.args[0].endswith("/documents:runQuery"))
        self.assertEqual(session.post.call_args.kwargs["json"]["structuredQuery"]["limit"],2)
        booking = store.get("demo")
        self.assertEqual(booking, dict(data, _version=doc["updateTime"]))
        session.get.return_value.json.side_effect = [{"nextPageToken":"next"}, {"documents":[doc]}]
        self.assertEqual(list(store.all()), [data])
        store.save(booking)
        self.assertEqual(session.request.call_args.kwargs["json"], opts["json"])
        session.request.return_value.status_code = 409
        with self.assertRaises(Problem) as caught:
            store.save(booking)
        self.assertEqual(caught.exception.status, 409)
        session.request.return_value.status_code = 200
        store.delete(booking)
        self.assertEqual(session.request.call_args.kwargs["params"],
                         {"currentDocument.updateTime": doc["updateTime"]})
