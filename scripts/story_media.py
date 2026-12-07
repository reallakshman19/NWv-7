"""Optional publisher-provided media and excerpts. No generated content."""
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit, parse_qsl
import re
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
        if parts.scheme != 'https' or parts.netloc not in ('c.ndtvimg.com', 'i.ndtvimg.com') or parts.fragment or not re.search(r'\.(?:jpe?g|png|webp)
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

def enrich_sections(sections, budget=60):
    # Round robin over sections; share a result only for the same article URL.
    pools = list(sections.values())
    unique = {}
    for i in range(max(map(len, pools), default=0)):
        for pool in pools:
            if i >= len(pool):
                continue
            row = pool[i]
            url = row.get('url')
            if url and (not row.get('imageUrl') or len(row.get('summary') or '') < 100):
                unique.setdefault(url, None)
    def supported(url):
        try:
            host = urlsplit(url).hostname or ''
            return any(host == h or host.endswith('.'+h) for h in PUBLISHERS)
        except ValueError:
            return False
    urls = [url for url in unique if supported(url)][:max(0, budget)]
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
            alternatives = [v for v in add_renditions([primary, *alternatives]) if v != primary][:2]
            if alternatives:
                row['imageAlternatives'] = alternatives
            if len(row.get('summary') or '') < 100 and len(extra.get('summary') or '') > len(row.get('summary') or ''):
                row['summary'] = extra['summary']
                row['summarySource'] = 'publisher_metadata'
, parts.path, re.I):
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
    return list(dict.fromkeys(url for value in candidates if (url := safe_image(value, base))))[:3]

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
            images = list(dict.fromkeys(v for x in parser.images if (v := safe_image(x, url))))[:3]
            image = next(iter(images), '')
            summary = next((parser.descriptions[k] for k in ('og:description','description','twitter:description') if parser.descriptions.get(k)), '')
            return {'imageUrl': image, 'imageAlternatives': images[1:], 'summary': re.sub(r'\s+', ' ', summary).strip()[:1000]}
    except Exception:
        return {}

def enrich_sections(sections, budget=60):
    # Round robin over sections; share a result only for the same article URL.
    pools = list(sections.values())
    unique = {}
    for i in range(max(map(len, pools), default=0)):
        for pool in pools:
            if i >= len(pool):
                continue
            row = pool[i]
            url = row.get('url')
            if url and (not row.get('imageUrl') or len(row.get('summary') or '') < 100):
                unique.setdefault(url, None)
    def supported(url):
        try:
            host = urlsplit(url).hostname or ''
            return any(host == h or host.endswith('.'+h) for h in PUBLISHERS)
        except ValueError:
            return False
    urls = [url for url in unique if supported(url)][:max(0, budget)]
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
            alternatives = [v for v in alternatives if v and v != primary][:2]
            if alternatives:
                row['imageAlternatives'] = alternatives
            if len(row.get('summary') or '') < 100 and len(extra.get('summary') or '') > len(row.get('summary') or ''):
                row['summary'] = extra['summary']
                row['summarySource'] = 'publisher_metadata'
