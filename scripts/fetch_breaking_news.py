"""Independent Breaking News acquisition; publish a scan heartbeat even when content is unchanged."""
import argparse
import calendar
import os
import sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(__file__))
import feedparser
import requests
from prefetch_common import H_MS, now_ms, read_json, write_json, normalize_basic_story, is_suppressed, compute_content_hash
from section_source_policy import get_section_feeds_map
from breaking_news_core import build_breaking_items, eligible_publication, publication_time, source_origin, same_event
from sections_news_identity import canonical_news_url, section_story_id
from urllib.parse import urlsplit

BREAKING_PATH = 'public/newsdata/breaking_latest.json'
BREAKING_SECTIONS = ['topStories', 'world', 'india']
RETAIN_HOURS = 6
MAX_ITEMS_PER_FEED = 15


def fetch_feed_items(job, ts):
    url, source, source_group, section = job
    items = []
    try:
        # Same bounded RSS transport pattern used by the Insight collector.
        with requests.get(url, timeout=(5, 12), stream=True, headers={
            'User-Agent': 'Mozilla/5.0 (compatible; NewsFeedReader/1.0)',
            'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml',
        }) as response:
            response.raise_for_status()
            content = bytearray()
            for chunk in response.iter_content(16384):
                content.extend(chunk)
                if len(content) > 1024 * 1024:
                    raise ValueError('Feed exceeds 1 MB source limit')
            feed = feedparser.parse(bytes(content))
        if not feed.version and not feed.entries:
            raise ValueError('unrecognized feed')
        for entry in feed.entries[:MAX_ITEMS_PER_FEED]:
            pub = entry.get('published_parsed')
            if not pub:
                continue
            pub_ms = int(calendar.timegm(pub) * 1000)
            if not ts - RETAIN_HOURS * H_MS <= pub_ms <= ts:
                continue
            raw = {'title': entry.get('title', ''), 'summary': entry.get('summary', ''),
                   'url': entry.get('link', ''), 'publishedAt': pub_ms,
                   'category': section, 'region': 'in', 'publishedAtSource': 'feed_published',
                   'timestampConfidence': 'high'}
            item = normalize_basic_story(raw, source, source_group, allow_fetch_time_fallback=False)
            item['id'] = section_story_id(item)
            if not canonical_news_url(item.get('url')):
                continue
            item['discoveredAt'] = ts
            updated = entry.get('updated_parsed')
            if updated:
                item['updatedAt'] = int(calendar.timegm(updated) * 1000)
            item['author'] = entry.get('author', '')
            item['sourceOrigin'] = source_origin(item)
            item.pop('author', None)
            if item.get('title') and item.get('url') and not is_suppressed(item, 'any'):
                items.append(item)
        return True, items
    except Exception as exc:
        print(f'  [warn] {source_group} ({section}): {type(exc).__name__}')
        return False, []


def recover_published_reports(failed_groups, ts, sections, insight):
    # Reuse already-acquired producer snapshots. They add current evidence,
    # never convert a failed direct RSS lane into a successful live scan.
    if not failed_groups:
        return []
    candidates = [row for rows in sections.get('sections', {}).values()
                  if isinstance(rows, list) for row in rows]
    candidates.extend(insight.get('stories', []))
    recovered = {}
    for row in candidates:
        if not isinstance(row, dict) or row.get('sourceGroup') not in failed_groups:
            continue
        url = canonical_news_url(row.get('url') or row.get('link'))
        if not url or urlsplit(url).hostname == 'news.google.com':
            continue
        if not eligible_publication(row, ts) or not row.get('title') or is_suppressed(row, 'any'):
            continue
        item = dict(row, url=url, publishedAt=publication_time(row.get('publishedAt')),
                    sourceOrigin=source_origin(row), acquisitionDelivery='published_snapshot_recovery')
        item['id'] = section_story_id(item)
        if url not in recovered or item['publishedAt'] > recovered[url]['publishedAt']:
            recovered[url] = item
    return list(recovered.values())


def collect_stories(ts):
    feeds = get_section_feeds_map()
    jobs = list({url: (url, source, group, section)
                 for section in BREAKING_SECTIONS
                 for url, source, group in feeds.get(section, [])}.values())
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda job: fetch_feed_items(job, ts), jobs))
    by_id = {}
    for ok, rows in results:
        for item in rows:
            sid = item.get('id')
            if sid and (sid not in by_id or item['publishedAt'] > by_id[sid]['publishedAt']):
                by_id[sid] = item
    successful = sum(ok for ok, _ in results)
    failed_groups = {job[2] for job, (ok, _) in zip(jobs, results) if not ok}
    recovered = recover_published_reports(failed_groups, ts, read_json('public/newsdata/sections_latest.json', {}), read_json('public/newsdata/insight_latest.json', {}))
    for item in recovered:
        by_id.setdefault(item['id'], item)
    return list(by_id.values()), successful, len(jobs)


def build_snapshot(existing, stories, successful, expected, ts):
    complete = expected > 0 and successful == expected
    status = 'success' if complete else 'partial' if successful else 'failed'
    current = build_breaking_items(stories, ts)
    # A repeated observation is not a new discovery. Keep first observed time
    # stable for retained article identities instead of refreshing it each scan.
    previous = {item.get('id'): item for item in existing.get('breaking', []) if item.get('id')}
    for item in current:
        prior = previous.get(item.get('id'), {})
        if prior.get('discoveredAt') and publication_time(prior.get('publishedAt')) == item['publishedAt']:
            item['discoveredAt'] = prior['discoveredAt']
    # Incomplete scans are not proof of withdrawal; retain only still-fresh prior items.
    if not complete:
        seen = {item.get('id') for item in current}
        current.extend(dict(item, publishedAt=publication_time(item.get('publishedAt')))
                       for item in existing.get('breaking', [])
                       if item.get('id') not in seen
                       and eligible_publication(item, ts)
                       and not any(same_event(item, fresh) for fresh in current))
    current.sort(key=lambda item: (item.get('breakingScore', 0), item.get('publishedAt', 0)), reverse=True)
    current = current[:8]
    content_hash = compute_content_hash(current)
    return {'schemaVersion': 1,
            'fetchedAt': ts if successful else existing.get('fetchedAt', 0),
            'contentHash': content_hash, 'breaking': current,
            'scan': {'attemptedAt': ts,
                     'lastSuccessfulAt': ts if successful else existing.get('scan', {}).get('lastSuccessfulAt', existing.get('fetchedAt', 0)),
                     'lastCompleteAt': ts if complete else existing.get('scan', {}).get('lastCompleteAt', 0),
                     'status': status, 'successfulFeeds': successful, 'expectedFeeds': expected,
                     'recoveredReports': sum(row.get('acquisitionDelivery') == 'published_snapshot_recovery' for row in stories)}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default=BREAKING_PATH, help='Write a separate candidate artifact when testing')
    args = parser.parse_args()
    ts = now_ms()
    existing = read_json(BREAKING_PATH, {})
    stories, successful, expected = collect_stories(ts)
    snapshot = build_snapshot(existing, stories, successful, expected, ts)
    # The scan heartbeat is distinct from content hash; publish it on every completed attempt.
    write_json(args.output, snapshot)
    print(f"Breaking scan {snapshot['scan']['status']}: {successful}/{expected} feeds; {len(snapshot['breaking'])} stories")


if __name__ == '__main__':
    main()
