"""Optional publisher-provided media and excerpts. No generated content."""
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit, parse_qsl
import re
import time
from concurrent.futures import ThreadPoolExecutor
import requests

# Page metadata enrichment is limited to these established publisher domains.
# Never follow aggregator redirects, credentials, arbitrary hosts or ports.
PUBLISHERS = (
    'bbc.com', 'bbc.co.uk', 'thehindu.com', 'ndtv.com', 'indiatimes.com',
    'indianexpress.com', 'hindustantimes.com', 'livemint.com', 'moneycontrol.com',
    'aljazeera.com', 'timesofoman.com', 'muscatdaily.com', 'omanobserver.om',
    'dtnext.in', 'techcrunch.com', 'theverge.com', 'espn.com', 'bollywoodhungama.com',
    'gadgets360.com', 'cnbc.com', 'reuters.com',
)

def safe_image(value, base=''):
    try:
        if not isinstance(value, str) or not value.strip():
            return ''
        url = urljoin(base, value.strip())
        parts = urlsplit(url)
        if parts.scheme != 'https' or not parts.hostname or parts.username or parts.password or len(url) > 2048:
            return ''
        if re.search(r'(?:favicon|spacer|tracking.pixel|transparent.gif|/logo[./_-])', parts.path, re.I):
            return ''
        return url
    except (TypeError, ValueError):
        return ''

def uncropped_publisher_image(value):
    """Recover the same unsigned image asset, not an authorization bypass."""
    try:
        parts = urlsplit(value)
        if parts.scheme != 'https' or parts.netloc not in ('c.ndtvimg.com', 'i.ndtvimg.com') or parts.fragment or not re.search(r'\.(?:jpe?g|png|webp)$', parts.path, re.I):
            return ''
        pairs = parse_qsl(parts.query, keep_blank_values=True)
        if len(pairs) != 1 or pairs[0][0] != 'im' or not re.fullmatch(r'(?:FeatureCrop|FaceCrop|FitAndFill),algorithm=dnn,width=\d{2,4},height=\d{2,4}', pairs[0][1]):
            return ''
        return urlunsplit((parts.scheme, parts.netloc, parts.path, '', ''))
    except (ValueError, TypeError):
        return ''

def add_renditions(values):
    supplied = list(dict.fromkeys(v for v in values if v))
    return list(dict.fromkeys([*supplied, *(v for u in supplied if (v := uncropped_publisher_image(u)))]))[:3]

class Metadata(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.images = []
        self.descriptions = {}
        self.inline = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        name = (a.get('property') or a.get('name') or '').lower()
        if tag == 'meta':
            if name in ('og:image', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'):
                self.images.append(a.get('content'))
            if name in ('og:description', 'twitter:description', 'description'):
                self.descriptions[name] = a.get('content') or ''
        if tag == 'img':
            self.inline.append(a.get('data-src') or a.get('src'))

def feed_media_candidates(entry, base):
    candidates = []
    for field in ('media_content', 'media_thumbnail', 'enclosures'):
        for media in entry.get(field, []) or []:
            mime = str(media.get('type', '')).lower()
            medium = str(media.get('medium', '')).lower()
            if (mime and not mime.startswith('image/')) or medium in ('video', 'audio', 'document'):
                continue
            if field == 'enclosures' and not mime.startswith('image/') and not re.search(r'\.(?:jpg|jpeg|png|webp)(?:[?#]|$)', str(media.get('href') or media.get('url') or ''), re.I):
                continue
            candidates.append(media.get('url') or media.get('href'))
    parser = Metadata()
    try:
        parser.feed(str(entry.get('summary', '')) + ' '.join(str(c.get('value', '')) for c in entry.get('content', []) or []))
        candidates += parser.inline
    except Exception:
        pass
    return add_renditions(url for value in candidates if (url := safe_image(value, base)))

def feed_media(entry, base):
    return next(iter(feed_media_candidates(entry, base)), '')

def publisher_metadata(url):
    try:
        parts = urlsplit(url)
        host = parts.hostname or ''
        if parts.scheme != 'https' or parts.username or parts.password or parts.port not in (None,443) or not any(host == h or host.endswith('.'+h) for h in PUBLISHERS):
            return {}
        with requests.get(url, timeout=(3, 4), stream=True, allow_redirects=False,
                          headers={'User-Agent':'Mozilla/5.0', 'Accept':'text/html'}) as response:
            if response.status_code != 200 or 'html' not in response.headers.get('Content-Type','').lower():
                return {}
            parser = Metadata()
            body = bytearray()
            for chunk in response.iter_content(16384):
                body.extend(chunk)
                if b'</head>' in body.lower() or len(body) >= 262144:
                    break
            parser.feed(body[:262144].decode(response.encoding or 'utf-8', errors='replace'))
            images = add_renditions(v for x in parser.images if (v := safe_image(x, url)))
            image = next(iter(images), '')
            summary = next((parser.descriptions[k] for k in ('og:description','description','twitter:description') if parser.descriptions.get(k)), '')
            return {'imageUrl': image, 'imageAlternatives': images[1:], 'summary': re.sub(r'\s+', ' ', summary).strip()[:1000]}
    except Exception:
        return {}

def supported_publisher_metadata_url(url):
    try:
        parts = urlsplit(url)
        host = parts.hostname or ''
        return parts.scheme == 'https' and not parts.username and not parts.password and parts.port in (None, 443) and any(host == h or host.endswith('.'+h) for h in PUBLISHERS)
    except (ValueError, TypeError):
        return False

def enrich_sections(sections, budget=60, recover_urls=None):
    # Round robin over sections; share a result only for the same article URL.
    recover_urls = set(recover_urls or ())
    pools = list(sections.values())
    unique = {}
    for i in range(max(map(len, pools), default=0)):
        for pool in pools:
            if i >= len(pool):
                continue
            row = pool[i]
            url = row.get('url')
            if url and (url in recover_urls or not row.get('imageUrl') or len(row.get('summary') or '') < 100):
                unique.setdefault(url, None)
    urls = sorted((url for url in unique if supported_publisher_metadata_url(url)), key=lambda url: url not in recover_urls)[:max(0, budget)]
    with ThreadPoolExecutor(max_workers=8) as executor:
        found = dict(zip(urls, executor.map(publisher_metadata, urls)))
    for pool in pools:
        for row in pool:
            extra = found.get(row.get('url'), {})
            if not row.get('imageUrl') and extra.get('imageUrl'):
                row['imageUrl'] = extra['imageUrl']
                row['imageSource'] = 'publisher_metadata'
            primary = row.get('imageUrl')
            alternatives = list(dict.fromkeys([*(row.get('imageAlternatives') or []), extra.get('imageUrl'), *(extra.get('imageAlternatives') or [])]))
            # For a rejected response prefer new publisher metadata over the old crop.
            if row.get('url') in recover_urls and extra.get('imageUrl'):
                alternatives = [extra['imageUrl'], *(extra.get('imageAlternatives') or []), *alternatives]
            alternatives = [v for v in add_renditions([primary, *alternatives]) if v != primary][:2]
            if alternatives:
                row['imageAlternatives'] = alternatives
            if len(row.get('summary') or '') < 100 and len(extra.get('summary') or '') > len(row.get('summary') or ''):
                row['summary'] = extra['summary']
                row['summarySource'] = 'publisher_metadata'
    return urls

# Inspect only explicitly supported public image CDN suffixes. DNS is resolved
# by HTTPS with certificate validation; redirects and credentials are disallowed.
IMAGE_CDNS = (
    'ndtvimg.com', 'bbci.co.uk', 'bbc.co.uk', 'thehindu.com', 'thgim.com',
    'indianexpress.com', 'indianexpresscdn.com', 'indiatimes.com', 'toiimg.com',
    'hindustantimes.com', 'livemint.com', 'moneycontrol.com',
    'aljazeera.com', 'timesofoman.com', 'muscatdaily.com', 'omanobserver.om',
    'dtnext.in', 'techcrunch.com', 'techcrunch.wordpress.com', 'i0.wp.com', 'i1.wp.com', 'i2.wp.com', 'espncdn.com', 'gadgets360.com',
    'bollywoodhungama.com', 'cnbcfm.com', 'reuters.com', 'reutersmedia.net',
)
PROBE_TTL_MS = 3 * 3600 * 1000
FAILED_TTL_MS = 30 * 60 * 1000

def probe_allowed(url):
    try:
        p = urlsplit(url)
        host = p.hostname or ''
        return bool(safe_image(url) and p.port in (None, 443) and any(host == h or host.endswith('.'+h) for h in IMAGE_CDNS))
    except (ValueError, TypeError):
        return False

def image_signature(data):
    if data.startswith(b'\xff\xd8\xff'): return 'jpeg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'): return 'png'
    if data.startswith((b'GIF87a', b'GIF89a')): return 'gif'
    if data.startswith(b'RIFF') and data[8:12] == b'WEBP': return 'webp'
    if len(data) >= 16 and data[4:8] == b'ftyp' and data[8:12] in (b'avif', b'avis'): return 'avif'
    return ''

def inspect_image_response(status, mime, prefix):
    mime = mime.split(';', 1)[0].strip().lower()
    if status in (404, 410): return 'missing'
    if status in (401, 403): return 'restricted'
    if status != 200: return 'unconfirmed'
    if mime in ('text/html', 'application/json', 'application/xml', 'text/xml') or prefix.lstrip().lower().startswith((b'<!doctype html', b'<html', b'<?xml', b'{')):
        return 'non_image'
    signature = image_signature(prefix)
    if signature and mime.startswith('image/'): return 'image_response'
    # A binary response with a generic or unusual MIME is not proof that
    # Chromium will display it. SVG and unfamiliar formats remain unconfirmed.
    return 'unconfirmed'

def inspect_image(url, now_ms):
    if not probe_allowed(url): return None
    try:
        with requests.get(url, stream=True, allow_redirects=False, timeout=(2, 3),
                          headers={'User-Agent':'Mozilla/5.0', 'Accept':'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5'}) as res:
            prefix = next(res.iter_content(512), b'') if res.status_code == 200 else b''
            state = inspect_image_response(res.status_code, res.headers.get('Content-Type',''), prefix)
            return {'state':state, 'checkedAt':now_ms, 'httpStatus':res.status_code, 'method':'stream-get-v2'}
    except requests.RequestException:
        return {'state':'unconfirmed', 'checkedAt':now_ms}

def resolve_section_media(sections, previous=None, budget=96, now_ms=None, metadata_budget=60):
    """Bounded, advisory GitHub publication metadata; never download image bodies."""
    now_ms = int(time.time()*1000) if now_ms is None else now_ms
    evidence = {}
    for pool in (previous or {}).get('sections', {}).values():
        for row in pool:
            for item in row.get('imageObservations', []) or []:
                if not isinstance(item, dict): continue
                url, checked, state = item.get('url'), item.get('checkedAt'), item.get('state')
                if not isinstance(checked, (int,float)) or not isinstance(url,str) or state not in ('image_response','non_image','missing','restricted','unconfirmed'): continue
                ttl = PROBE_TTL_MS if state == 'image_response' else FAILED_TTL_MS
                if 0 <= now_ms-checked < ttl and probe_allowed(url) and item.get('method') == 'stream-get-v2':
                    evidence[url] = {k:v for k,v in item.items() if k in ('state','checkedAt','httpStatus','method')}
    pools = list(sections.values())
    rows = [pool[i] for i in range(max(map(len,pools), default=0)) for pool in pools if i < len(pool)]
    def urls(row):
        return add_renditions(v for v in [row.get('imageUrl'), *(row.get('imageAlternatives') or [])] if safe_image(v))
    def probe(values, limit):
        pending = list(dict.fromkeys(url for url in values if url not in evidence and probe_allowed(url)))[:max(0,limit)]
        with ThreadPoolExecutor(max_workers=8) as executor:
            for url, result in zip(pending, executor.map(lambda url: inspect_image(url, now_ms), pending)):
                if result: evidence[url] = result
        return len(pending)
    # Prefer observed-problem CDN candidates, then sample across all sections.
    primary = [u for row in rows for u in urls(row)]
    ndtv = [u for u in primary if (urlsplit(u).hostname or '').endswith('.ndtvimg.com')]
    spent = probe(ndtv, budget//3)
    spent += probe(primary, max(0,budget*2//3-spent))
    bad = {'non_image','missing','restricted'}
    needs_recovery = {row.get('url') for row in rows if urls(row) and all(evidence.get(u,{}).get('state') in bad for u in urls(row))}
    if metadata_budget > 0:
        enrich_sections(sections, budget=metadata_budget, recover_urls=needs_recovery)
    refreshed = [u for row in rows if row.get('url') in needs_recovery for u in urls(row)]
    spent += probe([*refreshed, *(u for row in rows for u in urls(row))], budget-spent)
    for row in rows:
        candidates = urls(row)
        if not candidates: continue
        def rank(url):
            state = evidence.get(url,{}).get('state')
            return 0 if state == 'image_response' else 2 if state in bad else 1
        ordered = sorted(candidates, key=rank)
        row['imageUrl'] = ordered[0]
        row['imageAlternatives'] = ordered[1:]
        row['imageObservations'] = [dict(url=url, **evidence[url]) for url in ordered if url in evidence]
    counts = {}
    for item in evidence.values(): counts[item['state']] = counts.get(item['state'],0)+1
    print(f'[media-resolver] requests={spent}, cached/observed={counts}, recovery_articles={len(needs_recovery)}')
    return counts
