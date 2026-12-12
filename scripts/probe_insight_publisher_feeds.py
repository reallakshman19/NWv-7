"""Actual public RSS acquisition, branch-local evidence only; never publishes."""
import json
import sys
from pathlib import Path
from fetch_insight_stories import (SLOTS, get_active_slot_feeds, get_slot_feeds_map,
                                   fetch_slot_stories, merge_acquisition_health)
from prefetch_common import now_ms


def main(output):
    ts = now_ms()
    cache, health, reports = {}, {}, {}
    configured = {url for feeds in get_slot_feeds_map().values() for url, _, _ in feeds}
    active = {url for feeds in get_active_slot_feeds(ts).values() for url, _, _ in feeds}
    for slot in SLOTS:
        rows, outcomes = fetch_slot_stories(slot, ts=ts, feed_cache=cache)
        for group, result in outcomes.items():
            merge_acquisition_health(health, group, result)
        for row in rows:
            if row.get('url'):
                prior = reports.get(row['url'], {})
                reports[row['url']] = {key: row.get(key) for key in
                    ('url', 'publishedAt', 'publishedAtSource', 'sourceGroup', 'source', 'author', 'acquisitionFeedUrls')}
                reports[row['url']]['acquisitionFeedUrls'] = sorted(set(prior.get('acquisitionFeedUrls') or []) | set(row.get('acquisitionFeedUrls') or []))
    summary = {
        'checkedAt': ts, 'configuredFeeds': len(configured), 'activeFeeds': len(active),
        'attemptedDistinctFeeds': len(cache), 'notAttempted': sorted(configured - set(cache)),
        'successfulFeeds': sum(not isinstance(v, Exception) for v in cache.values()),
        'distinctReports': len(reports),
        'directPublisherGroups': sorted({r['sourceGroup'] for r in reports.values()
                                         if r['sourceGroup'] and r['sourceGroup'] != 'google_news'}),
        'wrapperReports': sum(r['sourceGroup'] == 'google_news' for r in reports.values()),
        'scope': 'Actual endpoint and article URL observations; not verified independent reporting origins',
        'health': health, 'reports': list(reports.values())
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({k: v for k, v in summary.items() if k not in ('health', 'reports')}))


if __name__ == '__main__':
    main(Path(sys.argv[1]))
