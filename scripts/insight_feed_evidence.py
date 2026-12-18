"""Bounded machine-readable publisher custody, independent of ranking.
The collector's configured RSS/Atom response is the source, not a search
wrapper or an article obtained by circumventing its access policy.
"""
import hashlib
import re
from urllib.parse import urlsplit

INCIDENT = re.compile(r"\b(?:blast|explosion|collapse|fire|flood|accident)\b", re.I)
FACILITY = re.compile(r"\b(?:mine|colliery|factory|refinery|warehouse|tunnel|bridge|construction site)\b", re.I)
MAX_TEXT = 6000

def capture_feed_response(url, response, content, observed):
    # The exact configured endpoint or same resource on www/bare alias only.
    try:
        a, b = urlsplit(url), urlsplit(response.url)
        ports = (a.port, b.port)
    except ValueError:
        return None
    if (a.scheme != 'https' or b.scheme != 'https' or a.username or b.username
        or any(ports) or a.hostname == 'news.google.com'
        or (a.hostname or '').removeprefix('www.') != (b.hostname or '').removeprefix('www.')
        or a.path.rstrip('/') != b.path.rstrip('/') or a.query != b.query):
        return None
    return {'feedUrl': url, 'resolvedUrl': response.url,
            'feedSha256': hashlib.sha256(content).hexdigest(), 'observedAt': observed}

def capture_entry(item, entry, response, strip):
    if not response or item.get('sourceGroup') == 'google_news':
        return None
    # Prefer complete content:encoded/Atom content, not a truncated prefix.
    body = [strip(c.get('value', '')) for c in (entry.get('content') or []) if isinstance(c, dict)]
    body = [s for s in body if s]
    if len(set(body)) > 1:
        return None
    full_summary = strip(entry.get('summary', ''))
    text = body[0] if body else full_summary
    candidate = item['title'] + ' ' + text
    if not text or len(text) > MAX_TEXT or not INCIDENT.search(candidate) or not FACILITY.search(candidate):
        return None
    if full_summary and full_summary not in text and full_summary != text:
        # Multiple variants must both be examined for competing occurrences.
        text = full_summary + '. ' + text
        if len(text) > MAX_TEXT:
            return None
    return {**response, 'url': item['url'], 'sourceGroup': item['sourceGroup'],
            'title': item['title'], 'summary': item['summary'],
            'publishedAt': item['publishedAt'], 'text': text,
            'field': 'content' if body else 'summary'}
