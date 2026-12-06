import unittest
from fetch_breaking_news import build_snapshot, H_MS


class PublicationTest(unittest.TestCase):
    def test_healthy_empty_and_failed_are_distinct(self):
        ts = 1780000000000
        good = build_snapshot({}, [], 2, 2, ts)
        self.assertEqual(good['scan']['status'], 'success')
        self.assertEqual(good['breaking'], [])
        bad = build_snapshot(good, [], 0, 2, ts + H_MS)
        self.assertEqual(bad['scan']['status'], 'failed')
        self.assertEqual(bad['scan']['lastSuccessfulAt'], ts)
        self.assertEqual(bad['scan']['attemptedAt'], ts + H_MS)
        self.assertEqual(bad['contentHash'], good['contentHash'])

    def test_empty_scan_advances_heartbeat_without_content_change(self):
        ts = 1780000000000
        first = build_snapshot({}, [], 2, 2, ts)
        second = build_snapshot(first, [], 2, 2, ts + 900000)
        self.assertEqual(second['contentHash'], first['contentHash'])
        self.assertEqual(second['scan']['lastSuccessfulAt'], ts + 900000)


if __name__ == '__main__':
    unittest.main()
