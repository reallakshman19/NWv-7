"""Bounded machine-readable publisher custody, independent of ranking.
The collector's configured RSS/Atom response is the source, not a search
wrapper or an article obtained by circumventing its access policy.
"""
import hashlib
import base64
import calendar
import html as html_lib
import re
from urllib.parse import urlsplit
from html.parser import HTMLParser

INCIDENT = re.compile(r"\b(?:blast|explosion|collapse|fire|flood|accident)\b", re.I)
FACILITY = re.compile(r"\b(?:mine|colliery|factory|refinery|warehouse|tunnel|bridge|construction site)\b", re.I)
MAX_TEXT = 6000

def strip_source_html(text):
    text = html_lib.unescape(text or '')
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', text)).strip()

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
            'feedSha256': hashlib.sha256(content).hexdigest(), 'observedAt': observed,
            'bytesBase64': base64.b64encode(content).decode('ascii')}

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
    if not text or len(text) > MAX_TEXT:
        return None
    if full_summary and full_summary not in text and full_summary != text:
        # Multiple variants must both be examined for competing occurrences.
        text = full_summary + '. ' + text
        if len(text) > MAX_TEXT:
            return None
    receipt = {k: v for k, v in response.items() if k != 'bytesBase64'}
    return {**receipt, 'url': item['url'], 'sourceGroup': item['sourceGroup'],
            'feedPosition': item['feedPosition'], 'incidentCandidate': bool(INCIDENT.search(candidate) and FACILITY.search(candidate)),
            'title': item['title'], 'summary': item['summary'],
            'publishedAt': item['publishedAt'], 'text': text,
            'field': 'content' if body else 'summary'}


class SourceLinks(HTMLParser):
    """Bounded links actually present in an accepted native entry."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.urls = set()

    def handle_starttag(self, tag, attrs):
        if tag != 'a' or len(self.urls) >= 12:
            return
        for key, value in attrs:
            if key == 'href' and isinstance(value, str) and 0 < len(value) <= 2048 and value.startswith('https://'):
                self.urls.add(value)
                break

def source_links(entry):
    urls = set()
    fields = [entry.get('summary', '')] + [c.get('value', '') for c in (entry.get('content') or []) if isinstance(c, dict)]
    for field in fields:
        if isinstance(field, str) and len(field) <= 24000:
            parser = SourceLinks()
            try:
                parser.feed(field)
                parser.close()
                urls.update(parser.urls)
            except (ValueError, AssertionError):
                continue  # malformed links never invalidate source-text custody
    return sorted(urls)[:12]

def verify_custody(batch):
    """Re-extract source-native fields from retained exact response bytes.
    The recorded clock is custody metadata, not a publisher attestation.
    Never use a digest alone as proof that an entry belongs to those bytes.
    """
    import feedparser
    if not isinstance(batch, dict) or batch.get('version') != 2:
        return {'records': [], 'decisions': [], 'metrics': {'sourceBodies': 0, 'verified': 0, 'rejected': 0}}
    sources, invalid = {}, set()
    for body in batch.get('sources', []):
        key = (body.get('feedUrl'), body.get('resolvedUrl'), body.get('feedSha256'), body.get('observedAt'))
        if key in sources or key in invalid:
            sources.pop(key, None)
            invalid.add(key)
            continue
        try:
            raw = base64.b64decode(body['bytesBase64'], validate=True)
            if not raw or len(raw) > 1_000_000 or hashlib.sha256(raw).hexdigest() != key[2]:
                raise ValueError('body-digest')
            parsed = feedparser.parse(raw)
            if not parsed.get('version'):
                raise ValueError('not-feed')
            sources[key] = parsed.entries
        except (ValueError, KeyError, TypeError):
            invalid.add(key)
    verified, decisions, linked_sources = [], [], []
    for record in batch.get('records', []):
        key = tuple(record.get(k) for k in ('feedUrl', 'resolvedUrl', 'feedSha256', 'observedAt'))
        reason = 'body-unverified'
        try:
            entries = sources[key]
            pos = record['feedPosition']
            if type(pos) is not int or not 0 <= pos < len(entries):
                raise ValueError('entry-position')
            entry = entries[pos]
            pub = int(calendar.timegm(entry['published_parsed']) * 1000)
            item = {'url': entry['link'][:4096].strip(), 'sourceGroup': record['sourceGroup'],
                    'title': strip_source_html(entry.get('title', ''))[:500].strip(),
                    'summary': strip_source_html(entry.get('summary', ''))[:2000].strip(),
                    'feedPosition': pos, 'publishedAt': pub}
            response = dict(zip(('feedUrl', 'resolvedUrl', 'feedSha256', 'observedAt'), key))
            expected = capture_entry(item, entry, response, strip_source_html)
            if expected != record:
                raise ValueError('entry-mismatch')
            verified.append(record)
            links = source_links(entry)
            if links:
                linked_sources.append({'feedUrl': record['feedUrl'], 'feedSha256': record['feedSha256'],
                                       'feedPosition': pos, 'observedAt': record['observedAt'], 'url': record['url'], 'links': links})
            reason = 'verified'
        except KeyError:
            pass
        except (ValueError, TypeError, OverflowError, OSError) as error:
            reason = str(error)
        decisions.append({'url': record.get('url'), 'feedUrl': record.get('feedUrl'), 'reason': reason})
    return {'sourceReferenceMs': batch.get('sourceReferenceMs'), 'records': verified, 'decisions': decisions, 'linkedSources': linked_sources,
            'metrics': {'sourceBodies': len(sources), 'verified': len(verified), 'rejected': len(decisions)-len(verified)}}

if __name__ == '__main__':
    import json
    import sys
    if len(sys.argv) == 2:
        with open(sys.argv[1], encoding='utf-8') as source:
            batch = json.load(source)
    else:
        batch = json.load(sys.stdin)
    json.dump(verify_custody(batch), sys.stdout, ensure_ascii=False, separators=(',', ':'))
