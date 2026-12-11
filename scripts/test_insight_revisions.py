import json
import unittest
from pathlib import Path
from insight_revisions import attach_revision_history, revision_id
from insight_json_contract import compute_snapshot_content_hash

class RealRevisionTests(unittest.TestCase):
    def setUp(self):
        self.fixture = json.loads(Path("benchmarks/insight/ins-r01-revision-observations.json").read_text())
        self.previous = self.fixture["previous"]
        self.current = self.fixture["current"]
        self.now = self.current["fetchedAt"]
    def test_eight_real_versions_including_same_publication_timestamp(self):
        actual = attach_revision_history(self.previous, self.current, self.now, 36, 3000000)
        self.assertEqual(len(actual["stories"]), 8)
        self.assertEqual(sum(a["publishedAt"] == b["publishedAt"] for a,b in zip(self.previous["stories"], self.current["stories"])), 5)
        for prior, row in zip(self.previous["stories"], actual["stories"]):
            self.assertEqual(row["id"], prior["id"])
            self.assertEqual(row["url"], prior["url"])
            self.assertEqual(row["revisionHistory"][0]["revisionId"], revision_id(prior))
            self.assertEqual(row["revisionHistory"][0]["title"], prior["title"])
            self.assertEqual(row["revisionHistory"][0]["summary"], prior["summary"])
            self.assertNotEqual(row["revisionId"], revision_id(prior))
        self.assertNotEqual(compute_snapshot_content_hash(actual["stories"]), compute_snapshot_content_hash(self.current["stories"]))
    def test_unchanged_republication_does_not_manufacture_new_version(self):
        actual = attach_revision_history(self.previous, self.current, self.now, 36, 3000000)
        repeated = attach_revision_history(actual, actual, self.now+1, 36, 3000000)
        self.assertEqual([row["revisionHistory"] for row in actual["stories"]], [row["revisionHistory"] for row in repeated["stories"]])
    def test_budget_drops_history_never_actual_news(self):
        actual = attach_revision_history(self.previous, self.current, self.now, 36, len(json.dumps(self.current, ensure_ascii=False).encode("utf8")))
        self.assertEqual(actual["stories"], self.current["stories"])

if __name__ == "__main__":
    unittest.main()
