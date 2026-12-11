"""Optional media-only enrichment of the existing Insight publication."""
from urllib.parse import urlsplit, urlunsplit
from story_media import safe_image, add_renditions, enrich_sections, supported_publisher_metadata_url

MEDIA_FIELDS = ('imageUrl', 'imageAlternatives', 'imageSource', 'imagePublisher', 'imageArticleUrl')

def article_key(value):
    try:
        p = urlsplit(value)
        if p.scheme not in ('https', 'http') or not p.hostname or p.username or p.password or p.hostname == 'news.google.com':
            return ''
        return urlunsplit((p.scheme, p.netloc, p.path or '/', p.query, ''))
    except (ValueError, TypeError, AttributeError):
        return ''

def enrich_insight_media(rows, section_snapshot, ts, policy):
    budget = int(policy['mediaMetadataBudget'])
    retry = int(policy['mediaMetadataRetryHours']) * 3600000
    index = {}
    for pool in section_snapshot.get('sections', {}).values():
        if not isinstance(pool, list):
            continue
        for row in pool:
            key = article_key(row.get('url') or row.get('link'))
            credit = row.get('source') or row.get('publisher')
            if not key or not credit or str(row.get('status', '')).lower() in ('withdrawn', 'removed', 'expired', 'retracted'):
                continue
            images = add_renditions(safe_image(v) for v in [row.get('imageUrl'), *(row.get('imageAlternatives') or [])])
            if images and key not in index:
                index[key] = dict(imageUrl=images[0], imageAlternatives=images[1:], imageSource='same_article_publication', imagePublisher=credit, imageArticleUrl=key)
    before = sum(bool(row.get('imageUrl')) for row in rows)
    reused = 0
    for row in rows:
        if not row.get('imageUrl') and (extra := index.get(article_key(row.get('url')))):
            row.update(extra)
            reused += 1
    eligible = [row for row in rows if not row.get('imageUrl') and supported_publisher_metadata_url(row.get('url'))]
    due = [row for row in eligible if ts - int(row.get('imageMetadataCheckedAt') or 0) >= retry]
    # Prefer unattempted articles; a repeatedly unavailable publisher cannot
    # consume the budget on every refresh. Recent articles break equal ties.
    due.sort(key=lambda row: (int(row.get('imageMetadataCheckedAt') or 0), -int(row.get('publishedAt') or 0)))
    copies = [dict(row) for row in due]
    attempted = set(enrich_sections({'insight': copies}, budget=budget)) if copies and budget>0 else set()
    found = {row.get('id'): row for row in copies if row.get('imageUrl')}
    recovered = 0
    for row in rows:
        if row.get('url') in attempted:
            row['imageMetadataCheckedAt'] = ts
        if not row.get('imageUrl') and (extra := found.get(row.get('id'))):
            row.update({field: extra[field] for field in MEDIA_FIELDS if field in extra})
            recovered += 1
    return {'total':len(rows), 'before':before, 'reused':reused, 'eligibleMetadata':len(eligible), 'due':len(due), 'attempted':len(attempted), 'metadataRecovered':recovered, 'after':sum(bool(row.get('imageUrl')) for row in rows)}
