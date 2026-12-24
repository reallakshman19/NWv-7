"""Preview pictures for release stories, from the publisher's own article page.

News searches bring release stories without a picture. Two publishers offer one
for link previews. It is used only when the page allows large previews
(robots: max-image-preview:large), and it always links to the article. A story
keeps its picture, so each page is read once.
"""
import re
import time
from calendar import timegm
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit

import requests

from story_media import Metadata, safe_image

HEADERS = {'User-Agent': 'NewsWeather-UpAhead/1.0 (public RSS planner)', 'Accept': 'text/html'}
PAUSE_SECONDS = 1.0
PAGES_PER_RUN = 24
FEED_PAGES = 8
MAX_HEAD_BYTES = 262_144
# A search result names the publisher but links to the search service, so the
# article's own address comes from the publisher's feed.
FEEDS = {'Kerala TV': 'https://www.keralatv.in/feed/'}
HOSTS = ('www.hindustantimes.com', 'www.keralatv.in')


def small_picture(url):
    """Hindustan Times serves the same picture at 400 pixels wide."""
    return re.sub(r'^(https://www\.hindustantimes\.com/ht-img/img/\d{4}/\d\d/\d\d)/1600x900/(?:logo/)?', r'\1/400x225/', str(url or ''))


def _words(title):
    return re.sub(r'[\W_]+', ' ', str(title or '')).casefold().strip()


class _Page(Metadata):
    def __init__(self):
        super().__init__()
        self.meta = {}

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        if tag == 'meta':
            row = dict(attrs)
            self.meta.setdefault((row.get('property') or row.get('name') or '').lower(), row.get('content') or '')


def _resized(url, meta):
    """Kerala TV keeps a 550 pixel copy, named after the picture's proportions."""
    width, height = (str(meta.get(f'og:image:{side}', '')) for side in ('width', 'height'))
    if not (url.startswith('https://www.keralatv.in/media/') and width.isdigit() and height.isdigit() and int(width) > 550):
        return url
    smaller = re.sub(r'(\.\w+)$', rf'-550x{round(550 * int(height) / int(width))}\1', url)
    time.sleep(PAUSE_SECONDS)
    try:
        return smaller if requests.head(smaller, headers=HEADERS, timeout=6).status_code == 200 else url
    except requests.RequestException:
        return url


def page_picture(url):
    """The article's preview picture, or None."""
    parts = urlsplit(str(url))
    if parts.scheme != 'https' or parts.netloc not in HOSTS:
        return None
    with requests.get(url, headers=HEADERS, timeout=(4, 8), stream=True, allow_redirects=False) as response:
        if response.status_code == 429:
            raise RuntimeError('The publisher asked for fewer requests')
        if response.status_code != 200 or 'html' not in response.headers.get('Content-Type', '').lower():
            return None
        body = bytearray()
        for chunk in response.iter_content(16_384):
            body.extend(chunk)
            if b'</head>' in body or len(body) >= MAX_HEAD_BYTES:
                break
    page = _Page()
    page.feed(body[:MAX_HEAD_BYTES].decode('utf-8', errors='replace'))
    if 'max-image-preview:large' not in page.meta.get('robots', '').replace(' ', ''):
        return None
    image = safe_image(small_picture(page.meta.get('og:image')))
    return _resized(image, page.meta) if image else None


def article_addresses(rows, read_feed):
    """Story id -> article address, for the stories found in their publisher's feed."""
    found = {}
    for publisher, feed_url in FEEDS.items():
        wanted = {_words(row['title']): row['id'] for row in rows if row.get('source') == publisher}
        oldest = min((row.get('publishedAt') or 0 for row in rows if row.get('source') == publisher), default=0)
        for number in range(1, FEED_PAGES + 1):
            # Older pages are worth reading only while several stories are missing.
            if not wanted or (number > 2 and len(wanted) < 3):
                break
            try:
                entries = read_feed(feed_url if number == 1 else f'{feed_url}?paged={number}').entries
            except (requests.RequestException, RuntimeError):
                break
            for entry in entries:
                story = wanted.pop(_words(entry.get('title')), None)
                if story:
                    found[story] = entry.get('link')
            dates = [timegm(entry['published_parsed']) * 1000 for entry in entries if entry.get('published_parsed')]
            if not dates or min(dates) < oldest - 86_400_000:
                break
    return found


def _read_host(stories):
    pictures = {}
    for story, url in stories:
        try:
            if image := page_picture(url):
                pictures[story] = image
        except (requests.RequestException, RuntimeError):
            break  # Ask again in the next run.
        time.sleep(PAUSE_SECONDS)
    return pictures


def add_release_pictures(pools, read_feed):
    """Fill in missing pictures in place; return {story id: picture} for all release stories."""
    rows = [row for pool in pools for row in pool if row.get('category') == 'movies' and row.get('id')]
    pictures = {row['id']: row['imageUrl'] for row in rows if row.get('imageUrl')}
    missing = list({row['id']: row for row in rows if row['id'] not in pictures and not row.get('posterUrl')}.values())
    addresses = {row['id']: row['url'] for row in missing if urlsplit(str(row.get('url'))).netloc in HOSTS}
    addresses.update(article_addresses([row for row in missing if row['id'] not in addresses], read_feed))
    by_host = {}
    for story, url in list(addresses.items())[:PAGES_PER_RUN]:
        by_host.setdefault(urlsplit(str(url)).netloc, []).append((story, url))
    with ThreadPoolExecutor(max_workers=len(HOSTS)) as pool:
        for found in pool.map(_read_host, by_host.values()):
            pictures.update(found)
    for row in rows:
        if not row.get('imageUrl') and row['id'] in pictures:
            row['imageUrl'] = pictures[row['id']]
    return pictures
