import unittest
from fetch_breaking_news import build_snapshot, recover_published_reports, H_MS


class PublicationTest(unittest.TestCase):
    def test_snapshot_recovery_does_not_fabricate_feed_success(self):
        ts = 1780000000000
        fresh = {'title':'Major earthquake hits coastal city', 'url':'https://indianexpress.com/article/example/', 'sourceGroup':'indian_express', 'publishedAt':ts-1000}
        stale = dict(fresh, publishedAt=ts-7*H_MS)
        wrapper = dict(fresh, url='https://news.google.com/rss/articles/example')
        recovered = recover_published_reports({'indian_express'}, ts, {'sections':{'india':[fresh, stale, wrapper]}}, {'stories':[fresh]})
        self.assertEqual(len(recovered), 1)
        snapshot = build_snapshot({}, recovered, 0, 2, ts)
        self.assertEqual(snapshot['scan']['status'], 'failed')
        self.assertEqual(snapshot['scan']['successfulFeeds'], 0)
        self.assertEqual(snapshot['scan']['recoveredReports'], 1)
        self.assertEqual(len(snapshot['breaking']), 1)

    def test_snapshot_recovery_reconciles_mixed_publication_formats(self):
        ts = 1780000000000
        common = {'title': 'Major earthquake hits coastal city', 'url': 'https://example.com/quake',
                  'sourceGroup': 'example'}
        older = dict(common, publishedAt='2026-05-28T20:26:36Z')
        newer = dict(common, publishedAt=ts-1000)
        recovered = recover_published_reports({'example'}, ts,
                                              {'sections': {'india': [older]}}, {'stories': [newer]})
        self.assertEqual([row['publishedAt'] for row in recovered], [ts-1000])

    def test_partial_scan_normalizes_retained_publication_before_sorting(self):
        ts = 1780000000000
        older = {'id': 'old', 'title': 'Major cyclone strikes remote island', 'sourceGroup': 'example',
                 'publishedAt': '2026-05-28T20:26:36Z', 'breakingScore': 2.5}
        current = {'id': 'new', 'title': 'Major earthquake hits coastal city', 'sourceGroup': 'example',
                   'publishedAt': ts-1000}
        snap = build_snapshot({'breaking': [older]}, [current], 1, 2, ts)
        self.assertEqual({row['id'] for row in snap['breaking']}, {'old', 'new'})
        self.assertTrue(all(isinstance(row['publishedAt'], int) for row in snap['breaking']))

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

    def test_repeat_scan_preserves_first_discovery_and_content_hash(self):
        ts = 1780000000000
        row = {'id':'earthquake', 'title':'Major earthquake hits coastal city',
               'publishedAt':ts-1000, 'publishedAtSource':'feed_published',
               'discoveredAt':ts, 'sourceGroup':'example'}
        first = build_snapshot({}, [row], 2, 2, ts)
        self.assertEqual(len(first['breaking']), 1)
        second = build_snapshot(first, [dict(row, discoveredAt=ts+900000)], 2, 2, ts+900000)
        self.assertEqual(second['breaking'][0]['discoveredAt'], ts)
        self.assertEqual(second['contentHash'], first['contentHash'])
        self.assertEqual(second['scan']['attemptedAt'], ts+900000)


if __name__ == '__main__':
    unittest.main()
