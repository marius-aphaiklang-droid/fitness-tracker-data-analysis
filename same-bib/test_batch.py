import asyncio
import json
import subprocess
import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from batch import ROWS, export_receipts, prepare, read_batch, replay, search


class BatchTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # All replay tests run after the first agent's image and audit log are gone.
        with TemporaryDirectory(prefix="sender ") as folder:
            config = prepare(folder)
            replies = asyncio.run(search(config, ROWS))
            cls.proofs = sorted(
                export_receipts(config, replies), key=lambda e: e["position"]
            )
        receiver = TemporaryDirectory(prefix="receiver ")
        cls.addClassCleanup(receiver.cleanup)
        config = prepare(receiver.name)
        (cls.mount,) = json.loads(config.read_bytes())["mounts"]

    def test_reversed_order_and_repeated_labels(self):
        rows = replay(self.mount, ROWS, reversed(self.proofs))
        self.assertEqual([row["label"] for row in rows[:2]], ["041", "041"])
        self.assertIn("west gate on Saturday", rows[0]["text"])
        self.assertIn("east hall on Sunday", rows[1]["text"])
        self.assertEqual(
            [row["status"] for row in rows[2:]], ["no-match", "partial", "ambiguous"]
        )
        for row in rows[2:]:
            self.assertNotIn("text", row)

    def rejected(self, proofs, mount=None):
        with self.assertRaises(subprocess.CalledProcessError) as error:
            replay(mount or self.mount, ROWS, proofs)
        self.assertEqual(error.exception.stdout, b"")

    def test_two_valid_bundles_assigned_to_the_wrong_requests(self):
        proofs = deepcopy(self.proofs)
        proofs[0]["position"], proofs[1]["position"] = 1, 0
        self.rejected(proofs)

    def test_missing_and_duplicated_rows(self):
        self.rejected(self.proofs[:-1])
        self.rejected([self.proofs[0], *self.proofs[:-1]])

    def test_sorted_outer_keys_preserve_receipt_bytes(self):
        path = Path(self.mount["path"]).parent / "copy.json"
        path.write_text(json.dumps(self.proofs, sort_keys=True), encoding="utf-8")
        self.assertEqual(read_batch(path), self.proofs)
        self.assertEqual(len(replay(self.mount, ROWS, read_batch(path))), 5)

    def test_sender_cannot_supply_a_path_or_a_new_request_list(self):
        path = Path(self.mount["path"]).parent / "wrong.json"
        for key in ("path", "rows", "pin"):
            proofs = deepcopy(self.proofs)
            proofs[0][key] = "other"
            path.write_text(json.dumps(proofs), encoding="utf-8")
            with self.assertRaises(ValueError):
                read_batch(path)
        path.write_bytes(b" " * 65537)
        with self.assertRaises(ValueError):
            read_batch(path)

    def test_shortened_quote(self):
        proofs = deepcopy(self.proofs)
        bundle = json.loads(proofs[0]["receiptJson"])
        bundle["receipt"]["returned"][0]["end"] -= 1
        proofs[0]["receiptJson"] = json.dumps(bundle)
        self.rejected(proofs)

    def test_wrong_receiver_pin(self):
        self.rejected(self.proofs, {**self.mount, "sha256": "0" * 64})


if __name__ == "__main__":
    unittest.main()
