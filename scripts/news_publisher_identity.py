"""Publisher identity shared with the existing browser Top Stories service."""
import json
import re
from pathlib import Path
from urllib.parse import urlsplit
from sections_news_identity import canonical_news_url

POLICY = json.loads((Path(__file__).resolve().parent.parent / 'config/news_publisher_identity.json').read_text(encoding='utf-8'))
DOMAINS = POLICY['domains']
ALIASES = dict(POLICY['aliases'])
VERIFIED = {family for _, family in DOMAINS}

def host_family(host):
    host = (host or '').lower().rstrip('.')
    return next((family for domain, family in DOMAINS if host == domain or host.endswith('.' + domain)), '')

def source_family(value):
    raw = str(value or '').strip().lower()
    if re.match(r'^https?://', raw) or re.fullmatch(r'[a-z0-9-]+(?:\.[a-z0-9-]+)+\.?', raw):
        url = canonical_news_url(raw if '://' in raw else 'https://' + raw)
        return host_family(urlsplit(url).hostname) if url else ''
    token = re.sub(r'[^a-z0-9]+', '_', raw.replace('&', ' and ')).strip('_')
    if token in ALIASES:
        return ALIASES[token]
    return next((family for prefix, family in POLICY['prefixes'] if token == prefix or token.startswith(prefix + '_')), token)

def useful(family):
    return bool(family and family not in ('unknown','source','publisher'))

def story_source_family(row):
    group, source = source_family(row.get('sourceGroup')), source_family(row.get('source'))
    raw_url = row.get('url') or row.get('link') or row.get('canonicalUrl') or row.get('canonical_url')
    if raw_url:
        url = canonical_news_url(raw_url)
        actual = host_family(urlsplit(url).hostname) if url else ''
        if actual:
            return actual
        return next((family for family in (group, source) if useful(family) and family not in VERIFIED), 'unknown')
    if group == 'google_news' and useful(source) and source != 'google_news':
        return source
    return next((family for family in (group, source) if useful(family)), group or source or 'unknown')
