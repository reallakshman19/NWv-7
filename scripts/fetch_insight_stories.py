"""
fetch_insight_stories.py — smart-TTL Insight story scraper.

Smart-TTL merge: a slot is only re-fetched when its TTL has expired.
Snapshot stories are retained up to the configured snapshot horizon from publishedAt.

Run via GitHub Actions (insight_refresh.yml):
  python scripts/fetch_insight_stories.py
"""
import glob
import calendar
import html as html_lib
import json
import os
import re
import sys
import time

def _strip_html(text):
    text = html_lib.unescape(text or '')
    text = re.sub(r'<[^>]+>', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()

# Allow importing from scripts/ when run from repo root
sys.path.insert(0, os.path.dirname(__file__))

import feedparser
import requests
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from prefetch_common import (
    H_MS, DAY_MS, now_ms, read_json, write_json,
    normalize_basic_story, is_suppressed, compute_content_hash
)
from insight_source_policy import get_active_slot_feeds_map, get_slot_feeds_map, write_source_policy_report
from insight_json_contract import optimize_insight_snapshot, compute_snapshot_content_hash
from insight_revisions import attach_revision_history
from story_media import feed_media_candidates
from insight_feed_evidence import capture_feed_response, capture_entry
from insight_media_recovery import enrich_insight_media

# ── Paths ─────────────────────────────────────────────────────────────────────
INSIGHT_PATH       = 'public/newsdata/insight_latest.json'
SOURCE_HEALTH_PATH = 'public/newsdata/insight_source_health.json'
SOURCE_POLICY_REPORT_PATH = 'public/newsdata/insight_source_policy_report.json'

# ── Slot config ───────────────────────────────────────────────────────────────
SLOTS = ['now', 'minus4h', 'minus12h', 'minus24h']

SLOT_TTL_HOURS = {
    'now':      1,
    'minus4h':  2,
    'minus12h': 3,  # was 6 — tighter re-fetch keeps older slots fresher
    'minus24h': 4,  # was 12 — prevents 12h stale content in 24–36h bucket
}

INSIGHT_POLICY = json.loads((Path(__file__).resolve().parents[1] / 'config' / 'insight_policy.json').read_text(encoding='utf-8'))
INSIGHT_RETAIN_HOURS = int(INSIGHT_POLICY['snapshotRetentionHours'])
INSIGHT_ARCHIVE_KEEP_DAYS = 7
MAX_FEED_BYTES = 1_000_000
MAX_FEED_ITEMS = 40
MAX_SNAPSHOT_STORIES = 1000
MAX_SNAPSHOT_BYTES = 3_000_000

# ── Source policy / feed registry ─────────────────────────────────────────────
# Feed list is loaded from config/insight_sources.json so source mix can be tuned
# without changing scraper logic.
SLOT_FEEDS = get_slot_feeds_map()

def get_current_source_health() -> dict:
    return read_json(SOURCE_HEALTH_PATH, {'lastChecked': 0, 'sources': {}}).get('sources', {})


def get_active_slot_feeds(ts=None) -> dict:
    return get_active_slot_feeds_map(get_current_source_health(), ts=ts)


DEFAULT_SNAPSHOT = {
    'schemaVersion': 2,
    'fetchedAt': 0,
    'contentHash': '',
    'slotMeta': {s: {'fetchedAt': 0, 'storyIds': []} for s in SLOTS},
    'stories': [],
}


# ── TTL helpers ───────────────────────────────────────────────────────────────
def slot_is_fresh(slot_meta: dict, slot: str, ts: int) -> bool:
    fetched_at = slot_meta.get(slot, {}).get('fetchedAt', 0)
    return bool(fetched_at) and 0 <= (ts - fetched_at) < SLOT_TTL_HOURS[slot] * H_MS


def keep_recent_stories(stories: list, ts: int) -> list:
    cutoff = ts - INSIGHT_RETAIN_HOURS * H_MS
    def usable(story):
        try:
            published = int(story.get('publishedAt') or 0)
            return cutoff <= published <= ts and str(story.get('publishedAtSource') or '').lower() not in {'missing','invalid','unknown','fetch_time_fallback','fetch_fallback','fetchedat','updated_parsed'} and str(story.get('timestampConfidence') or '').lower() not in {'low','unknown','fallback','inferred','estimated'}
        except (ValueError, TypeError, OverflowError):
            return False
    return [s for s in stories if isinstance(s, dict) and usable(s)]


# ── Feed fetch ────────────────────────────────────────────────────────────────
def merge_acquisition_health(target: dict, source_group: str, result: dict) -> None:
    # Multiple configured feeds may share a publisher. A failed sibling must
    # not erase a real successful acquisition or suppress the entire group.
    prior = target.get(source_group, {})
    feeds = {**prior.get('feeds', {}), **result.get('feeds', {})}
    if result.get('feedUrl') and not result.get('feeds'):
        feeds[result['feedUrl']] = {k: v for k, v in result.items() if k != 'feeds'}
    outcomes = list(feeds.values())
    if not outcomes:
        return
    best = max(outcomes, key=lambda row: (bool(row.get('ok')), int(row.get('items', 0))))
    target[source_group] = {**best, 'ok': any(row.get('ok') for row in outcomes),
                            'items': sum(int(row.get('items', 0)) for row in outcomes),
                            'feeds': feeds}


def fetch_slot_stories(slot: str, *, ts=None, feed_cache=None, feed_receipts=None, feed_custody=None) -> tuple[list, dict]:
    results, source_health = [], {}
    ts = int(ts if ts is not None else now_ms())
    feed_cache = feed_cache if feed_cache is not None else {}
    active_feeds = get_active_slot_feeds()
    for url, source, source_group in active_feeds[slot]:
        try:
            if url not in feed_cache:
                try:
                    # One bounded request per distinct URL per run. Redirects,
                    # TLS verification and publication clocks remain genuine.
                    with requests.get(url, timeout=12, stream=True, headers={
                        'User-Agent': 'Mozilla/5.0 (compatible; NewsWeatherInsight/1.0)',
                        'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml',
                    }) as response:
                        response.raise_for_status()
                        content = bytearray()
                        for chunk in response.iter_content(16_384):
                            content.extend(chunk)
                            if len(content) > MAX_FEED_BYTES:
                                raise ValueError('Feed exceeds 1 MB source limit')
                        parsed = feedparser.parse(bytes(content))
                        if not parsed.get('version'):
                            raise ValueError('Source is not a recognized RSS/Atom feed')
                        feed_cache[url] = parsed
                        if feed_custody is not None:
                            feed_custody[url] = capture_feed_response(url, response, bytes(content), now_ms())
                except Exception as error:
                    feed_cache[url] = error
            feed = feed_cache[url]
            if isinstance(feed, Exception):
                raise feed
            items = []
            slot_entries = feed.entries
            # Bound accepted genuine articles, rather than discarding all
            # valid later entries because early feed entries have bad clocks.
            eligible = []
            for idx, entry in enumerate(slot_entries):
                try:
                    pub = entry.get('published_parsed')
                    if not pub:
                        continue
                    pub_ms = int(calendar.timegm(pub) * 1000)
                    link = entry.get('link', '')
                    if not ts - INSIGHT_RETAIN_HOURS * H_MS <= pub_ms <= ts or urlsplit(link).scheme not in ('http', 'https'):
                        continue
                except (ValueError, TypeError, OverflowError, OSError):
                    continue
                if not _strip_html(entry.get('title', '')):
                    continue
                eligible.append((pub_ms, idx, entry, link))
            for pub_ms, idx, entry, link in sorted(eligible, key=lambda v: (-v[0], v[1]))[:MAX_FEED_ITEMS]:
                raw = {
                    'title':       _strip_html(entry.get('title', ''))[:500],
                    'summary':     _strip_html(entry.get('summary', ''))[:2000],
                    'url':         link[:4096],
                    'publishedAt': pub_ms,
                    'publishedAtSource': 'feed_published',
                    'feedPosition': idx,
                    'feedLength': len(slot_entries),
                }
                # A search wrapper is never authenticated Reuters or another
                # wire origin merely because the query mentions that outlet.
                wrapper = urlsplit(url).hostname == 'news.google.com'
                item = normalize_basic_story(raw, 'Google News' if wrapper else source,
                                             'google_news' if wrapper else source_group,
                                             allow_fetch_time_fallback=False)
                # Preserve actual feed-supplied attribution, never infer a wire
                # service from a search query or the configured feed name.
                if not wrapper:
                    author = _strip_html(str(entry.get('author') or '')).strip()[:500]
                    if author:
                        item['author'] = author
                # Endpoint custody is acquisition provenance, never proof of
                # independently gathered reporting or original wire authorship.
                item['acquisitionFeedUrls'] = [url]
                if feed_receipts is not None and feed_custody is not None:
                    receipt = capture_entry(item, entry, feed_custody.get(url), _strip_html)
                    if receipt:
                        feed_receipts.append(receipt)
                # Retain only media supplied with the actual publisher entry.
                media = [] if wrapper else feed_media_candidates(entry, link)
                if media:
                    item['imageUrl'] = media[0]
                    item['imageSource'] = 'publisher_feed'
                    item['imageAlternatives'] = media[1:]
                items.append(item)
            merge_acquisition_health(source_health, source_group, {
                'ok':      True,
                'items':   len(items),
                'feedUrl': url,
                'checkedAt': ts,
            })
            results.extend(items)
        except Exception as e:
            merge_acquisition_health(source_health, source_group, {
                'ok':      False,
                'error':   str(e),
                'items':   0,
                'feedUrl': url,
                'checkedAt': ts,
            })
    return results, source_health


# ── Core merge ────────────────────────────────────────────────────────────────
def refresh_insight_snapshot(old_snapshot: dict, ts: int, feed_receipts=None, feed_bodies=None) -> tuple[dict, dict]:
    retained       = keep_recent_stories(old_snapshot.get('stories', []), ts)
    retained_by_id = {s['id']: s for s in retained if s.get('id')}
    old_slot_meta  = old_snapshot.get('slotMeta', {})
    new_slot_meta  = {}
    fresh_items    = []
    all_source_health: dict = {}
    feed_cache = {}
    feed_custody = {} if feed_bodies is None else feed_bodies

    for slot in SLOTS:
        if slot_is_fresh(old_slot_meta, slot, ts):
            # Slot is within TTL — reuse existing storyIds (prune any that aged out)
            valid_ids = [
                sid for sid in old_slot_meta.get(slot, {}).get('storyIds', [])
                if sid in retained_by_id
            ]
            new_slot_meta[slot] = {
                'fetchedAt': old_slot_meta[slot]['fetchedAt'],
                'storyIds':  valid_ids,
            }
            print(f'  [{slot}] fresh (skipped) — {len(valid_ids)} retained IDs')
        else:
            # Slot TTL expired — re-fetch
            capture_options = {'feed_receipts': feed_receipts, 'feed_custody': feed_custody} if feed_receipts is not None else {}
            raw_items, health = fetch_slot_stories(slot, ts=ts, feed_cache=feed_cache, **capture_options)
            for group, outcome in health.items():
                merge_acquisition_health(all_source_health, group, outcome)
            normalized = []
            for item in raw_items:
                if is_suppressed(item, 'any'):
                    continue
                item.setdefault('fetchedForSlots', [])
                if slot not in item['fetchedForSlots']:
                    item['fetchedForSlots'].append(slot)
                normalized.append(item)
            fresh_items.extend(normalized)
            new_slot_meta[slot] = {
                'fetchedAt': ts if any(row.get('ok') for row in health.values()) else old_slot_meta.get(slot, {}).get('fetchedAt', 0),
                'storyIds':  list(dict.fromkeys([x['id'] for x in normalized] + [sid for sid in old_slot_meta.get(slot, {}).get('storyIds', []) if sid in retained_by_id])),
            }
            print(f'  [{slot}] re-fetched — {len(normalized)} stories')

    # Merge retained + fresh by ID (fresh wins on fetchedForSlots union)
    # Preserve the original clock for a known article, even when the feed
    # republishes or revises its text. No observation clock substitutes for it.
    prior_by_url = {row.get('url'): row for row in old_snapshot.get('stories', []) if row.get('url') and row.get('publishedAt')}
    all_by_id = {**retained_by_id}
    for item in fresh_items:
        prior = prior_by_url.get(item.get('url'))
        if prior and str(prior.get('publishedAtSource') or '').lower() not in {'missing', 'invalid', 'unknown', 'fetch_time_fallback', 'fetch_fallback', 'fetchedat', 'updated_parsed'} and str(prior.get('timestampConfidence') or '').lower() not in {'low', 'unknown', 'fallback', 'inferred', 'estimated'}:
            try:
                original = int(prior['publishedAt'])
                if 0 < original < int(item.get('publishedAt') or 0) and original <= ts:
                    item['publishedAt'] = original
                    for field in ('publishedAtSource', 'timestampConfidence', 'publishedAtConfidence', 'timestampSource'):
                        if field in prior:
                            item[field] = prior[field]
            except (ValueError, TypeError, OverflowError):
                pass
        sid = item.get('id')
        if not sid:
            continue
        if sid in all_by_id:
            existing = set(all_by_id[sid].get('fetchedForSlots', []))
            new      = set(item.get('fetchedForSlots', []))
            feed_urls = sorted(set(all_by_id[sid].get('acquisitionFeedUrls', [])) | set(item.get('acquisitionFeedUrls', [])))
            all_by_id[sid] = {**all_by_id[sid], **item, 'fetchedForSlots': sorted(existing | new)}
            if feed_urls:
                all_by_id[sid]['acquisitionFeedUrls'] = feed_urls
        else:
            all_by_id[sid] = item

    all_stories = sorted(keep_recent_stories(list(all_by_id.values()), ts), key=lambda row: row['publishedAt'], reverse=True)
    # Preserve temporal evidence under the existing publication budget.
    # Age buckets are not extra network acquisition requests.
    bounds = [(0, 4), (4, 12), (12, 24), (24, 36), (36, 48), (48, INSIGHT_RETAIN_HOURS)]
    buckets = [[row for row in all_stories if low * H_MS <= ts - row['publishedAt'] < high * H_MS or (high == INSIGHT_RETAIN_HOURS and ts - row['publishedAt'] == high * H_MS)] for low, high in bounds]
    bounded = [row for bucket in buckets for row in bucket[:MAX_SNAPSHOT_STORIES // len(bounds)]]
    if len(all_stories) > len(bounded):
        kept = {row['id'] for row in bounded}
        bounded.extend(row for row in all_stories if row['id'] not in kept)
    all_stories = bounded[:MAX_SNAPSHOT_STORIES]
    # Media-only recovery must never change the publication clock or textual evidence.
    media_summary = None
    if any(row.get('ok') for row in all_source_health.values()):
        try:
            media_summary = enrich_insight_media(all_stories, read_json('public/newsdata/sections_latest.json', {}), ts, INSIGHT_POLICY)
            print(f'  [media] {json.dumps(media_summary)}')
        except Exception as error:
            print(f'  [media-warning] {error}')
    valid_ids   = {row['id'] for row in all_stories}

    # Clean stale IDs from slotMeta
    for slot in SLOTS:
        new_slot_meta[slot]['storyIds'] = [
            sid for sid in new_slot_meta[slot]['storyIds'] if sid in valid_ids
        ]

    snapshot = {
        'schemaVersion': 2,
        'fetchedAt':     ts if any(row.get('ok') for row in all_source_health.values()) else old_snapshot.get('fetchedAt', 0),
        'contentHash':   compute_content_hash(all_stories),
        'slotMeta':      new_slot_meta,
        'stories':       all_stories,
        **({'mediaRecovery': media_summary} if media_summary is not None else {}),
        'acquisitionSummary': {'checkedAt': ts, 'successfulSources': sum(bool(row.get('ok')) for row in all_source_health.values()),
                               'failedSources': sum(not row.get('ok') for row in all_source_health.values()),
                               'uniqueFeedRequests': len(feed_cache), 'maxStories': MAX_SNAPSHOT_STORIES},
    }

    optimized_snapshot = optimize_insight_snapshot(snapshot, ts)
    optimized_snapshot = attach_revision_history(old_snapshot, optimized_snapshot, ts, INSIGHT_RETAIN_HOURS, MAX_SNAPSHOT_BYTES)
    optimized_snapshot['contentHash'] = compute_snapshot_content_hash(optimized_snapshot['stories'])
    if len(json.dumps(optimized_snapshot, ensure_ascii=False).encode('utf8')) > MAX_SNAPSHOT_BYTES:
        raise ValueError('Insight snapshot exceeds 3 MB publication limit')
    return optimized_snapshot, all_source_health


# ── Source health ─────────────────────────────────────────────────────────────
def update_source_health(new_health: dict) -> None:
    from insight_endpoint_health import persist_endpoint_health
    ts = now_ms()
    existing = read_json(SOURCE_HEALTH_PATH, {'lastChecked': 0, 'sources': {}})
    existing['sources'] = persist_endpoint_health(existing.get('sources', {}), new_health, ts)
    existing['lastChecked'] = ts
    write_json(SOURCE_HEALTH_PATH, existing)


# ── Archive management ────────────────────────────────────────────────────────
def prune_old_archives() -> None:
    cutoff_ms = now_ms() - INSIGHT_ARCHIVE_KEEP_DAYS * DAY_MS
    for path in glob.glob('public/newsdata/insight_20*.json'):
        try:
            date_str = os.path.basename(path).replace('insight_', '').replace('.json', '')
            file_dt  = datetime.strptime(date_str, '%Y-%m-%d').replace(tzinfo=timezone.utc)
            file_ms  = int(file_dt.timestamp() * 1000)
            if file_ms < cutoff_ms:
                os.remove(path)
                print(f'  pruned archive: {path}')
        except Exception:
            pass


# ── Entry point ───────────────────────────────────────────────────────────────
def main() -> None:
    ts      = now_ms()
    old     = read_json(INSIGHT_PATH, DEFAULT_SNAPSHOT)
    old_hash = old.get('contentHash', '')
    print(f'Refreshing insight snapshot (ts={ts})…')
    feed_receipts, feed_bodies = [], {}
    new_snap, health = refresh_insight_snapshot(old, ts, feed_receipts=feed_receipts, feed_bodies=feed_bodies)

    if not health and all(slot_is_fresh(old.get('slotMeta', {}), slot, ts) for slot in SLOTS):
        print('All slots remain within TTL; publication clock is unchanged')
        return
    # Persist actual endpoint failures even when no publication can advance.
    # Otherwise each retry forgets the outage and repeatedly calls failed URLs.
    update_source_health(health)
    write_source_policy_report(get_active_slot_feeds(), get_current_source_health(), report_path=Path(SOURCE_POLICY_REPORT_PATH))
    if not any(row.get('ok') for row in health.values()):
        raise RuntimeError('No source acquisition succeeded; prior publication is preserved')
    write_json(INSIGHT_PATH, new_snap)
    # Sidecar belongs to this exact acquisition, not a later or older snapshot.
    # It is local worker input and deliberately not in the public commit list.
    unique = {(r['feedUrl'], r['feedPosition'], r['feedSha256']): r for r in feed_receipts}
    used_feeds = {r['feedUrl'] for r in unique.values()}
    try:
        write_json('public/newsdata/insight_feed_evidence.json', {
            'version': 2, 'sourceReferenceMs': new_snap['fetchedAt'], 'records': list(unique.values()),
            'sources': [body for url, body in feed_bodies.items() if body and url in used_feeds]})
    except OSError as error:
        print(f'WARNING: source-native evidence unavailable; exact acquisition binding prevents reuse: {error}')
    if old_hash == new_snap.get('contentHash'):
        print('  contentHash unchanged — story content stable')

    archive_path = f"public/newsdata/insight_{datetime.now(timezone.utc).strftime('%Y-%m-%d')}.json"
    write_json(archive_path, new_snap)

    prune_old_archives()

    from source_health import zero_item_warnings
    final_health = read_json(SOURCE_HEALTH_PATH, {'sources': {}}).get('sources', {})
    for w in zero_item_warnings(final_health):
        print(f'  [health-warn] {w}')

    print(
        f'Done. stories={len(new_snap["stories"])}, '
        f'contentHash={new_snap["contentHash"]}'
    )


if __name__ == '__main__':
    main()
