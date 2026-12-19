import sys
import unittest
from datetime import datetime, timezone
from unittest.mock import Mock

sys.path.insert(0, "api")
from firestore_store import Firestore, FailedPrecondition, Problem
from google.cloud.firestore_v1.document import DocumentReference


class FirestoreTests(unittest.TestCase):
    def test_writes(self):
        client = Mock()
        store = Firestore(client)
        ref = Mock(spec=DocumentReference)
        client.collection.assert_called_once_with("bookings")
        store.bookings.document.return_value = ref
        data = {"id": "demo", "guests": []}
        store.save(data)
        ref.create.assert_called_once_with(data)
        doc = ref.get.return_value
        doc.exists = True
        doc.update_time = datetime.now(timezone.utc)
        doc.to_dict.return_value = data
        booking = store.get("demo")
        store.save(booking)
        self.assertEqual(ref.update.call_args.args[0], data)
        self.assertEqual(ref.update.call_args.kwargs["option"]._last_update_time, doc.update_time)
        ref.update.side_effect = FailedPrecondition("stale")
        with self.assertRaises(Problem) as caught:
            store.save(booking)
        self.assertEqual(caught.exception.status, 409)
        store.delete(booking)
        self.assertEqual(ref.delete.call_args.kwargs["option"]._last_update_time, doc.update_time)
