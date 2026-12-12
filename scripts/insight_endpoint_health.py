"""Insight-only persistence of observed RSS endpoint outcomes.

A publisher group is not a feed URL or an independent reporting origin.
Unobserved sibling feeds retain their own clocks, not the last group result.
"""
from source_health import merge_source_health


def endpoint_health(group_health, url):
    if not group_health:
        return {}
    if isinstance(group_health.get('feeds'), dict):
        return group_health['feeds'].get(url, {})
    # Older publications stored a single known endpoint per publisher.
    legacy_url = group_health.get('feedUrl')
    return group_health if not legacy_url or legacy_url == url else {}


def _clock(row):
    try:
        return int(row.get('checkedAt') or row.get('lastCheckedAt') or 0)
    except (TypeError, ValueError, OverflowError):
        return 0


def persist_endpoint_health(existing, results, ts):
    merged = dict(existing or {})
    for group, result in (results or {}).items():
        prior = merged.get(group, {})
        feeds = dict(prior.get('feeds') or {})
        if not feeds and prior.get('feedUrl'):
            feeds[prior['feedUrl']] = {k: v for k, v in prior.items() if k != 'feeds'}
        observations = result.get('feeds')
        if not isinstance(observations, dict):
            url = result.get('feedUrl')
            observations = {url: result} if url else {}
        accepted = []
        for url, row in observations.items():
            if not url or not isinstance(row, dict) or 'ok' not in row:
                continue
            observed = _clock(row)
            if not 0 < observed <= ts:
                continue
            previous = feeds.get(url, {})
            if observed <= _clock(previous):
                continue
            feeds[url] = merge_source_health(previous, {**row, 'feedUrl': url,
                'error': row.get('error') or row.get('lastError')}, observed)
            accepted.append(feeds[url])
        if not accepted:
            continue
        # Publisher summary describes only this acquisition, not historical
        # successes. Endpoint records preserve their own last-good clocks.
        best = max(accepted, key=lambda row: (row['ok'], row['items']))
        summary = {'ok': any(row['ok'] for row in accepted),
                   'items': sum(row['items'] for row in accepted),
                   'feedUrl': best['feedUrl'], 'error': best.get('lastError')}
        group_clock = max(row['lastCheckedAt'] for row in accepted)
        if group_clock >= _clock(prior):
            record = merge_source_health(prior, summary, group_clock)
        else:
            record = dict(prior)
        merged[group] = {**record, 'feeds': feeds}
    return merged
