"""
fetch_upahead_events.py — UpAhead events / offers / alerts pre-fetch.

Runs at most 8× per day (three-hour UTC cadence) via upahead_refresh.yml.
Holidays are not collected here: the app has its own official calendar, and
news about exams, travel or history is not a holiday.

Every item in the output MUST have:
  publishedAt, eventStartAt, eventEndAt, expiryAt,
  dateConfidence, dateSource, city, region, localityScore,
  plannerEligible, suppressionReason, actionabilityScore

Acquisition uses the available RSS entries published in the preceding 7 days.
Retention follows each item's lifecycle after merging revisions into the snapshot.

Eligibility gate (is_planner_eligible):
  - suppressionReason must be None
  - expiryAt (if set) must be in the future
  - eventStartAt (if set) must be within [-6h, +7 days]
  - localityScore >= 0.30
  - dateConfidence != 'unknown' unless category is 'alerts' or 'shopping'
"""
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from calendar import timegm
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(__file__))

import feedparser
import requests
from html import unescape
from urllib.parse import urlencode, urlsplit
from fetch_tmdb_releases import fetch_tmdb_releases
from enrich_upahead_contract import RETENTION_POLICY, merge_upahead_snapshot
from upahead_place_files import HOME_CITIES, in_main_file, publish_place_files, stored_place_items
from story_media import safe_image
from upahead_release_pictures import add_release_pictures, small_picture
from upahead_places import CITIES, STATE_CODES, find_place, places_named_in, region_code
from upahead_local_policy import airline_names, announces_fare_sale, classify_retail_offer, explicit_city, source_authority
from upahead_disaster_alerts import SOURCE_ID as DISASTER_SOURCE, collect_disaster_alerts
from upahead_local_collectors import SOURCES as LOCAL_SOURCES, collect_local_source
from prefetch_common import (
    H_MS, DAY_MS, now_ms, read_json, write_json,
    make_story_id, is_suppressed,
)

THIS_YEAR = datetime.now().year


# Public feeds are asked gently: one request at a time per host with a pause, each
# address once per run, and nothing more from a host that asks us to stop.
HOST_PAUSE_SECONDS = 1.2
# No answer or a server error this often in a row counts as a refusal too.
HOST_FAILURE_LIMIT = 3
SKIPPED = 'Skipped: this source asked for fewer requests'
_feeds, _hosts, _hosts_lock = {}, {}, threading.Lock()


def _host_state(url):
    with _hosts_lock:
        return _hosts.setdefault(urlsplit(url).netloc, dict(lock=threading.Lock(), last=0.0, refused=False, failures=0))


def _safe_feed_parse(url, timeout=8):
    host = _host_state(url)
    with host['lock']:
        if url not in _feeds:
            _feeds[url] = _request_feed(url, timeout, host)
    if isinstance(_feeds[url], Exception):
        raise _feeds[url]
    return _feeds[url]


def _request_feed(url, timeout, host):
    """The parsed feed, or the error that every user of this address should report."""
    error = RuntimeError(SKIPPED)
    for attempt in range(2):
        if host['refused'] or host['failures'] >= HOST_FAILURE_LIMIT:
            return error
        time.sleep(max(0, host['last'] + HOST_PAUSE_SECONDS - time.monotonic()))
        host['failures'] += 1  # Until the source answers.
        try:
            # Per-request timeout; do not mutate the process-wide socket timeout.
            response = requests.get(url, timeout=timeout, headers={
                'User-Agent': 'NewsWeather-UpAhead/1.0 (public RSS planner)',
                'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml',
            })
            status = getattr(response, 'status_code', 200)
            host['refused'] = status == 429
            if status < 500:
                host['failures'] = 0
            response.raise_for_status()
            feed = feedparser.parse(response.content)
            if not feed.entries and (feed.get('bozo') or not feed.get('version')):
                raise RuntimeError('Response is not a usable RSS/Atom feed')
            return feed
        except (requests.RequestException, RuntimeError) as caught:
            error = caught
        finally:
            host['last'] = time.monotonic()
    return error


# ── Paths ─────────────────────────────────────────────────────────────────────
UP_AHEAD_PATH      = 'public/data/up_ahead.json'
SOURCE_HEALTH_PATH = 'public/data/up_ahead_source_health.json'

# ── Category feeds ────────────────────────────────────────────────────────────
# Disjunctions are grouped: joining every event keyword with AND returned zero
# matches; ungrouped shopping OR terms returned unrelated international sales.
def google_feed(query, source, location='India'):
    place = find_place(location)
    india = not place or place['country'] == 'India'
    params = dict(q=query + ' when:7d', hl='en-IN' if india else 'en-US',
                  gl='IN' if india else 'US', ceid='IN:en' if india else 'US:en')
    return ('https://news.google.com/rss/search?' + urlencode(params), source, 'google_news')


FULL_CITIES = [row['name'] for row in CITIES.values() if row['coverage'] == 'full']
CITY_QUERIES = {
    'events': ('Events', '(event OR concert OR exhibition OR workshop OR expo OR fair)'),
    'alerts': ('Alerts', '("power cut" OR "power shutdown" OR "water supply" OR "road closure" OR advisory)'),
    'weather_alerts': ('Weather', '("weather warning" OR "rain alert" OR cyclone OR "heavy rain")'),
    'sports': ('Sports', '(fixture OR tournament OR "match schedule")'),
    'civic': ('Civic', '(shutdown OR "traffic diversion" OR "traffic restriction" OR "truck traffic" OR "traffic ban" OR "water interruption" OR "public notice" OR deadline)'),
}
# Other places use one search for every kind of notice. Each category then
# applies its own rules to the same result.
NOTICE_QUERY = ('Notices', '("power cut" OR "power shutdown" OR "water supply" OR "road closure" OR "traffic diversion" '
                           'OR "traffic restriction" OR "weather warning" OR "heavy rain" OR cyclone OR "public notice")')


def city_feed(category, name, terms=None, *, shared_notices=False):
    label, words = NOTICE_QUERY if shared_notices and category != 'events' else CITY_QUERIES[category]
    return google_feed(f'{terms or name} {words}', f'Google News {name} {label}', name)


CATEGORY_FEEDS = {
    'movies': {'India': [
        ('https://www.hindustantimes.com/feeds/rss/entertainment/tamil-cinema/rssfeed.xml',
         'Hindustan Times Tamil', 'hindustan_times'),
        ('https://www.hindustantimes.com/feeds/rss/entertainment/bollywood/rssfeed.xml',
         'Hindustan Times Bollywood', 'hindustan_times'),
        google_feed('(Tamil movie OR Tamil OTT) (release OR releasing OR premiere)', 'Google News Tamil Releases'),
        google_feed('(Hindi movie OR Hindi OTT) (release OR releasing OR premiere)', 'Google News Hindi Releases'),
    ]},
    'shopping': {
        'online-india': [google_feed('(Amazon India OR Flipkart) (sale OR discount OR offer) (India OR Indian)', 'India online retailer discovery'),
                         google_feed('(intitle:Croma OR intitle:"Reliance Digital" OR intitle:"Vijay Sales" OR intitle:Myntra) (intitle:sale OR intitle:discount OR intitle:"% off")',
                                     'India store chain sales'),
                         google_feed('(intitle:"Shoppers Stop" OR intitle:Pantaloons OR intitle:Pothys OR intitle:RmKV) (intitle:sale OR intitle:discount OR intitle:offers)',
                                     'India fashion store sales')],
        'online-oman': [google_feed('(Lulu OR Hypermax) Oman (online OR app OR delivery) (sale OR discount OR offer)', 'Oman online retailer discovery', 'Oman')],
        'Chennai': [google_feed('Chennai Lulu (sale OR discount OR offer)', 'Chennai LuLu discovery', 'Chennai')],
        'Muscat': [google_feed('(Muscat OR Seeb OR Ghubrah OR Mawaleh OR "across Oman") (Lulu OR Hypermax OR "Sharaf DG" OR "eXtra Oman") (sale OR discount OR offer)', 'Muscat retailer discovery', 'Muscat')],
    },
    # One search per group keeps each query short enough for the source.
    'airlines': {'global': [google_feed('(' + ' OR '.join(f'intitle:"{name}"' for name in airline_names(group)) + ') '
                                        '(intitle:sale OR intitle:fares OR intitle:discount OR intitle:"% off")', label)
                            for group, label in (('india', 'Google News Airline Offers'), ('gulf', 'Google News Gulf Airline Offers'))]},
    **{category: {city: [city_feed(category, city, shared_notices=city not in HOME_CITIES)] for city in FULL_CITIES
                  if category != 'sports' or city in HOME_CITIES} for category in CITY_QUERIES},
}

# Direct city publishers remain usable when search discovery fails. Their city
# section is acquisition scope only: every notice still needs affected-city and
# public-service intent evidence in its own text.
for _category in ('alerts', 'weather_alerts', 'civic'):
    CATEGORY_FEEDS[_category]['Chennai'].append((
        'https://timesofindia.indiatimes.com/rssfeeds/2950623.cms', 'Times of India Chennai', 'times_of_india'))
    CATEGORY_FEEDS[_category]['Muscat'].append((
        'https://timesofoman.com/feed', 'Times of Oman', 'times_of_oman'))
CATEGORY_FEEDS['civic']['Muscat'].append((
    'https://www.omanobserver.om/rssFeed/1/47', 'Oman Observer ROP', 'oman_observer'))

# The other cities share one search per state.
STATE_GROUPS = {}
for _row in CITIES.values():
    if _row['coverage'] == 'basic':
        STATE_GROUPS.setdefault(_row['state'], []).append(_row['name'])


def all_searches():
    return [(category, location, feed) for category, places in CATEGORY_FEEDS.items()
            for location, feeds in places.items() for feed in feeds] + [
        (category, state, city_feed(category, state, '(' + ' OR '.join(f'"{city}"' for city in cities) + ')', shared_notices=True))
        for state, cities in STATE_GROUPS.items() for category in CITY_QUERIES if category != 'sports']


# Google News refused the 25th search of a run (2026-12-22). A run therefore sends
# 20, always those checked longest ago, so that no city waits forever. National
# searches and the home cities have their own share. Other feeds are read each time.
SEARCHES_PER_RUN = {'home': 8, 'other': 12}


def was_skipped(row):
    return str(row.get('error', '')).startswith('Skipped')


def jobs_for_run(previous):
    checked = {}
    for row in previous.values():
        if not was_skipped(row):
            checked[row.get('url')] = max(checked.get(row.get('url'), 0), row.get('checkedAt', 0))
    searches = {'home': {}, 'other': {}}
    for _, location, (url, _, group) in all_searches():
        if group == 'google_news':
            other = location in STATE_GROUPS or location in FULL_CITIES and location not in HOME_CITIES
            searches['other' if other else 'home'][url] = checked.get(url, 0)
    chosen = {url for share, urls in searches.items() for url in sorted(urls, key=urls.get)[:SEARCHES_PER_RUN[share]]}
    # Longest waiting first, in case the source stops us earlier than expected.
    return sorted(((category, location, [feed]) for category, location, feed in all_searches()
                   if feed[2] != 'google_news' or feed[0] in chosen), key=lambda job: checked.get(job[2][0][0], 0))


# ── Locality config ───────────────────────────────────────────────────────────
LOCATION_LOCALITY = {
    **{city: {'city': city, 'region': region_code(find_place(city)), 'localityScore': 0.9 if city == 'Trichy' else 1.0}
       for city in FULL_CITIES},
    **{state: {'city': None, 'region': STATE_CODES[state], 'localityScore': 0.7} for state in STATE_GROUPS},
    'India':   {'city': None,      'region': 'india', 'localityScore': 0.5},
    'Oman':    {'city': None,      'region': 'oman',  'localityScore': 0.5},
    'online':  {'city': None,      'region': None,    'localityScore': 0.3},
    'global':  {'city': None,      'region': None,    'localityScore': 0.3},
}


# ── Date extraction ───────────────────────────────────────────────────────────
from upahead_dates import (announces_release, event_day_boundary, extract_event_date,
                           extract_event_dates, extract_release_dates, postpones_release)


# ── Expiry derivation ─────────────────────────────────────────────────────────
def derive_expiry(event_start_ms, event_end_ms, published_ms, category, location=None):
    """Return the expiry instant after the final advertised day."""
    if event_start_ms:
        # A film stays listed for a while after it opens; other days just end.
        after = RETENTION_POLICY['displayAfterStartDays'].get(category, 0) if not event_end_ms else 0
        return event_day_boundary(event_end_ms or event_start_ms + (1 + after) * DAY_MS, location)
    if event_end_ms:
        return event_day_boundary(event_end_ms, location)
    if category in ('shopping', 'airlines', 'alerts', 'weather_alerts', 'civic'):
        return published_ms + RETENTION_POLICY['categoryDefaultRetentionHours'][category] * H_MS
    return None


def postponement(title, event_start_ms, published_ms):
    """Facts to add to a film story whose headline says that the film is postponed.

    Without a new day it is news rather than a date, so it ends a week after the report.
    """
    if not postpones_release(title):
        return {}
    return dict(releaseStatus='postponed', **({} if event_start_ms else dict(expiryAt=published_ms + 7 * DAY_MS)))


def recent_publication_ms(entry, ts: int) -> int | None:
    published = entry.get('published_parsed') or entry.get('updated_parsed')
    if published is None:
        return None
    published_ms = timegm(published) * 1000
    return published_ms if ts - 7 * DAY_MS <= published_ms <= ts else None


# ── Eligibility gate ──────────────────────────────────────────────────────────
def is_planner_eligible(item: dict, ts: int) -> bool:
    category = item.get('category', '')
    if item.get('suppressionReason'):
        return False
    if item.get('expiryAt') and item['expiryAt'] <= ts:
        return False
    event_start = item.get('eventStartAt')
    if event_start:
        days_ahead = (event_start - ts) / DAY_MS
        ongoing = event_start <= ts < (item.get('eventEndAt') or 0)
        today_only = item.get('datePrecision') == 'day' and event_start // DAY_MS == ts // DAY_MS
        if not ongoing and not today_only and (days_ahead < -0.25 or days_ahead > 7):
            return False
    else:
        # No event date: allow only categories that don't require one,
        # OR 'events' that are very recent (≤2 days) from a high-locality source
        if category == 'events' and item.get('localityScore', 0) >= 0.7:
            if (ts - item.get('publishedAt', 0)) <= 2 * DAY_MS:
                pass  # recent high-locality event without date: allow
            else:
                return False
        elif category not in ('shopping', 'alerts', 'weather_alerts', 'civic', 'airlines'):
            return False
    if item.get('localityScore', 0) < 0.30:
        return False
    if item.get('dateConfidence') == 'unknown' and category not in ('alerts', 'shopping', 'weather_alerts', 'civic', 'events'):
        return False
    return True


# ── Actionability heuristic ───────────────────────────────────────────────────
def estimate_actionability(item: dict) -> float:
    score = 0.5
    category = item.get('category', '')
    title_l  = (item.get('title', '') + ' ' + item.get('summary', '')).lower()

    # High-action keywords
    if re.search(r'\b(book|register|apply|deadline|last day|today only|limited|urgent|evacuate|do not|warning)\b', title_l):
        score += 0.3
    # Low-action keywords (informational only)
    if re.search(r'\b(review|recap|opinion|analysis|explained|why|how|who is)\b', title_l):
        score -= 0.2

    if category in ('alerts', 'weather_alerts', 'civic'):
        score += 0.2
    if category == 'shopping':
        score += 0.15
    if category == 'events':
        score += 0.1

    return round(max(0.0, min(1.0, score)), 2)


# ── Feed parse ────────────────────────────────────────────────────────────────
INTENT = {
    'alerts': r'\b(power cut|power shutdown|outage|water interruption|road closure|traffic diversion|traffic restriction|traffic ban|advisory|warning|disruption|evacuat\w*|suspend\w*|cancel\w*|closed|closure)\b',
    'weather_alerts': r'\b(weather|rain|cyclone|storm|flood|heatwave|imd|met)\b.*\b(warn\w*|alert|heavy|severe|red|orange)\b|\b(warn\w*|alert|heavy|severe)\b.*\b(rain|cyclone|storm|flood|heatwave)\b',
    'civic': r'\b(notice|advisory|deadline|apply|registration|power cut|shutdown|water supply|interruption|traffic diversion|road closure|road work|closed|closure|service disruption)\b',
    'shopping': r'\b(sale|discount|coupon|offer|deal|off)\b',
    'events': r'\b(event|concert|workshop|exhibition|expo|festival|conference|marathon|performance|fair|show|meet|opening)\b',
    'sports': r'\b(match|fixture|tournament|championship|race|kick.off|schedule)\b',
}


def has_category_intent(category, text):
    if category == 'movies':
        # Judge the headline alone: articles about actors often mention a date.
        return announces_release(text)
    if category == 'alerts':
        # Search query/category labels are NOT an actionable public alert.
        # Demand concrete community impact or a water-safety instruction,
        # then apply existing source city, publication and expiry gates.
        impact = re.search(
            r'\b(?:power (?:cut|shutdown|outage)|electricity (?:outage|cut)|'
            r'(?:power|electricity|water)\s+supply(?:\s+(?:will|may|is|was|be|been|being|has|to|temporarily|scheduled|remain)){0,6}\s+(?:suspended|interrupted|cut|shut\s+off)|'
            r'water (?:supply )?(?:cut|outage|interruption|shutdown)|'
            r'road (?:closure|closed|blocked)|traffic (?:diversion|restriction|ban)|'
            r'public transport (?:suspended|disruption)|'
            r'evacuation order|evacuate (?:residents|homes|areas)|'
            r'public safety (?:warning|advisory)|'
            r'(?:residents|commuters|drivers) (?:warned|advised|urged) to|'
            r'service (?:shutdown|suspension|disruption)|'
            r'airport (?:closure|closed)|school (?:closure|closed))\b',
            text, re.I)
        # The earlier allowlist dropped issuer-backed public-health notices
        # such as a boil-water advisory while excluding medical airlift news.
        public_health = re.search(
            r'\b(?:boil[\s-]+water (?:advisory|warning|notice|order)|'
            r'water[\s-]+contamination (?:warning|advisory|notice)|'
            r'(?:tap|drinking) water (?:contamination|warning|advisory)|'
            r'(?:contaminated|unsafe) (?:(?:tap|drinking) )?water.{0,80}'
            r'(?:residents|advised|avoid drinking|boil|warning|advisory)|'
            r'(?:residents|households) (?:are )?(?:warned|advised|urged) to '
            r'(?:boil|avoid drinking) (?:(?:tap|drinking) )?water)\b',
            text, re.I)
        # Do not reject a genuine residential warning merely because an
        # article ALSO mentions a medical evacuation. Isolated rescue news
        # matches neither positive action gate and therefore remains excluded.
        return bool(impact or public_health)
    if category == 'civic':
        # A court issuing a notice, a political registration or a retrospective
        # road project is not a current service notice for residents.
        utility = r'\bwater supply\b.{0,60}\b(?:interrupt\w*|suspend\w*|cut|disrupt\w*|halt\w*|reduc\w*|restor\w*|notice|advisory)\b|\b(?:interrupt\w*|suspend\w*|cut|disrupt\w*|halt\w*|reduc\w*|restor\w*|notice|advisory)\b.{0,60}\bwater supply\b'
        return bool(re.search(utility, text, re.I) or re.search(r'\b(power (?:cut|shutdown)|shutdown|water interruption|'
                              r'traffic (?:diversion|restriction|ban)|truck (?:traffic|movement).{0,40}(?:restrict\w*|suspend\w*|ban)|road (?:closure|closed)|service disruption|'
                              r'(?:property|municipal|water) tax|(?:public|civic|municipal) (?:notice|advisory)|'
                              r'(?:apply|application|registration|payment).{0,35}deadline|'
                              r'deadline.{0,35}(?:apply|application|registration|payment))\b', text, re.I))
    if category in ('shopping', 'airlines') and re.search(r'\b(sold out|unavailable|vanished|sale ended|offer expired)\b', text, re.IGNORECASE):
        return False
    if category == 'airlines':
        return announces_fare_sale(text)
    if category == 'shopping' and not re.search(
        r'\b(croma|reliance digital|vijay sales|myntra|shoppers stop|pantaloons|pothys|rmkv|amazon|flipkart|lulu|hypermax|sharaf dg|extra|discount|coupon|offer|deal)\b|%\s*off',
        text, re.IGNORECASE
    ):
        return False
    return bool(re.search(INTENT.get(category, r'.'), text, re.IGNORECASE))


def without_publisher(text, publisher):
    """Search results end a headline and a summary with the publisher's name."""
    return re.sub(r'(?:^|\s+-\s+|\s+)' + re.escape(publisher) + r'\s*$', '', text, flags=re.I) if publisher else text


def item_locality(text, acquisition_location, publisher=''):
    """City and region a story is about. `text` must not carry the publisher's
    name: "Kerala TV" or "Pune Mirror" says who wrote it, not where it happens."""
    metadata = dict(LOCATION_LOCALITY.get(acquisition_location, {'city': None, 'region': None, 'localityScore': 0.3}))
    # A search location is acquisition scope, not proof of the event venue.
    named = places_named_in(text)
    cities = [place for place in named if place['kind'] in ('city', 'elsewhere')]
    if not named:
        # Only a paper of the searched city itself stands in for a missing place.
        cities = [place for place in places_named_in(publisher) if place['kind'] == 'city' and place['name'] == acquisition_location]
    city = next((place for place in cities if place['name'] == acquisition_location), cities[0] if cities else None)
    if city:
        return {**metadata, 'city': city['name'], 'region': region_code(city)}
    state = next(iter(named), None)
    return {**metadata, 'city': None, **({'region': region_code(state)} if state else {})}


def acquisition_summary(health, ts):
    by_category = {}
    for row in health.values():
        category = row['category']
        totals = by_category.setdefault(category, dict(attemptedSources=0, successfulSources=0,
                                                       failedSources=0, returnedItems=0))
        totals['attemptedSources'] += 1
        totals['successfulSources'] += int(row['ok'])
        totals['failedSources'] += int(not row['ok'])
        totals['returnedItems'] += row.get('items', 0)
        checked = row.get('checkedAt', ts)
        totals['checkedAt'] = max(checked, totals.get('checkedAt', 0))
        # A state search checks each of its cities.
        for city in STATE_GROUPS.get(row.get('city'), [row['city']] if row.get('city') else []):
            local = totals.setdefault('byLocation', {}).setdefault(city, dict(
                attemptedSources=0, successfulSources=0, failedSources=0, returnedItems=0, checkedAt=checked))
            local['checkedAt'] = min(checked, local['checkedAt'])
            local['attemptedSources'] += 1
            local['successfulSources'] += int(row['ok'])
            local['failedSources'] += int(not row['ok'])
            local['returnedItems'] += row.get('items', 0)
    totals = {key: sum(row[key] for row in by_category.values())
              for key in ('attemptedSources', 'successfulSources', 'failedSources', 'returnedItems')}
    return dict(**totals, byCategory=by_category, checkedAt=ts,
                status='failed' if not totals['successfulSources'] else 'partial' if totals['failedSources'] else 'success')


def with_last_checks(rows, previous, ts):
    """This run's evidence, plus the last check of each search that waits its turn."""
    configured = {f'{category}:{location}:{feed[0]}' for category, location, feed in all_searches()}
    kept = {key: row for key, row in previous.items()
            if key in configured and not was_skipped(row) and ts - row.get('checkedAt', 0) <= 48 * H_MS}
    return {**kept, **{key: row for key, row in rows.items() if key not in kept or not was_skipped(row)}}


def feed_image(entry):
    """A small picture the feed itself offers, or None. Large ones are left out."""
    for row in [*(entry.get('media_thumbnail') or []), *(entry.get('media_content') or [])]:
        url = str(row.get('url') or '')
        small = small_picture(url)
        width = str(row.get('width') or '')
        if small != url or (width.isdigit() and int(width) <= 640):
            return safe_image(small) or None
    return None


def fetch_category_items(category: str, location: str, feeds: list, ts: int) -> tuple[list, dict]:
    results, source_health = [], {}
    locality_meta = LOCATION_LOCALITY.get(location, {'city': None, 'region': None, 'localityScore': 0.3})

    for url, source, source_group in feeds:
        try:
            feed = _safe_feed_parse(url)
            before = len(results)
            for entry in feed.entries[:100]:
                pub_ms = recent_publication_ms(entry, ts)
                if pub_ms is None:
                    continue
                title   = entry.get('title', '').strip()
                summary = re.sub(r'<[^>]+>', ' ', unescape(entry.get('summary', ''))).strip()[:2000]
                link    = entry.get('link', '').strip()

                raw_text = f"{title} {summary}"
                if not title or not link.startswith(('https://', 'http://')) or not has_category_intent(
                        category, title if category == 'movies' else raw_text):
                    continue
                entry_source = entry.get('source') or {}
                publisher_name = entry_source.get('title') or source
                publisher_url = entry_source.get('href') or link
                # Google appends the publisher to the headline. It is provenance,
                # not event identity or an event-date token.
                title = re.sub(r'\s+-\s+' + re.escape(publisher_name) + r'\s*$', '', title, flags=re.I)
                place_text = f'{title} {without_publisher(summary, publisher_name)}'
                retail_scope = classify_retail_offer(raw_text, publisher_url, location, place_text) if category == 'shopping' else None
                if category == 'shopping' and not retail_scope:
                    continue
                if category in ('alerts', 'weather_alerts', 'civic') and not explicit_city(raw_text, location):
                    continue
                locality_meta = item_locality(place_text, location, publisher_name)
                if retail_scope:
                    locality_meta.update(city=retail_scope['city'], region=retail_scope['offerMarket'])
                elif category in ('alerts', 'weather_alerts', 'civic'):
                    locality_meta['city'] = explicit_city(raw_text, location)
                if category == 'movies':
                    locality_meta['city'] = None  # Releases are national.
                # Without a city, use the country's clock rather than UTC.
                venue = locality_meta.get('city') or locality_meta.get('region')
                date_text = ' • '.join(filter(None, (title, summary)))
                event_start_ms, event_end_ms, date_conf = (
                    extract_release_dates(title, summary, pub_ms, venue) if category == 'movies'
                    else extract_event_dates(date_text, pub_ms, venue))
                expiry_ms = derive_expiry(event_start_ms, event_end_ms, pub_ms, category, venue)
                event_day = event_start_ms
                precision = 'day' if event_start_ms else None
                if category in ('alerts', 'weather_alerts', 'civic') and event_start_ms and event_end_ms is None:
                    clocks = re.search(r'\bfrom\s+(\d{1,2})(?:[.:](\d{2}))?\s*([ap])\.?m\.?\s*(?:to|until|[–-])\s*(\d{1,2})(?:[.:](\d{2}))?\s*([ap])\.?m\.?', date_text, re.I)
                    if clocks:
                        a, b, c, d, e, f = clocks.groups()
                        if 1 <= int(a) <= 12 and 1 <= int(d) <= 12 and int(b or 0) < 60 and int(e or 0) < 60:
                            start_minutes = (int(a) % 12 + (12 if c.lower() == 'p' else 0))*60 + int(b or 0)
                            end_minutes = (int(d) % 12 + (12 if f.lower() == 'p' else 0))*60 + int(e or 0)
                            if start_minutes < end_minutes:
                                midnight = event_day_boundary(event_day, venue)
                                event_start_ms = midnight + start_minutes*60_000
                                event_end_ms = expiry_ms = midnight + end_minutes*60_000
                                precision = 'time'

                item = {
                    'title':        title,
                    'summary':      summary,
                    'url':          link,
                    'source':       publisher_name,
                    'sourceUrl':    publisher_url,
                    'sourceAuthority': source_authority(publisher_url) if category in ('alerts', 'weather_alerts', 'civic') else 'retailer_or_news',
                    'sourceGroup':  source_group,
                    'category':     category,
                    'publishedAt':  pub_ms,
                    'eventStartAt': event_start_ms,
                    'eventEndAt':   event_end_ms,
                    'expiryAt':     expiry_ms,
                    'dateConfidence': date_conf,
                    'dateSource':   'title_or_summary' if event_start_ms else 'none',
                    'datePrecision': precision,
                    'eventDateKey': datetime.fromtimestamp(event_day/1000, timezone.utc).date().isoformat() if event_day else None,
                    'acquisitionLocation': location,
                    'city':         locality_meta['city'],
                    'region':       locality_meta['region'],
                    'localityScore': locality_meta['localityScore'],
                    'language':     'en',
                }
                if category == 'movies':
                    item.update(postponement(title, event_start_ms, pub_ms))
                if image := feed_image(entry):
                    item['imageUrl'] = image
                if retail_scope:
                    item.update(retail_scope)
                item['id'] = make_story_id(item)
                is_suppressed(item, category)  # sets suppressionReason
                item['actionabilityScore'] = estimate_actionability(item)
                item['plannerEligible']    = is_planner_eligible(item, ts)

                results.append(item)

            source_health[f'{category}:{location}:{url}'] = {'category': category, 'source': source,
                'city': location, 'url': url, 'checkedAt': ts,
                'ok': True, 'items': len(results) - before, 'lastSuccess': ts}
        except Exception as e:
            source_health[f'{category}:{location}:{url}'] = {'category': category, 'source': source,
                'city': location, 'url': url, 'checkedAt': ts,
                'ok': False, 'error': str(e), 'items': 0}

    return results, source_health


def still_admitted(item):
    """Reapply current admission rules to records published by an earlier run.

    This never touches the user's independently saved Planner reminders.
    """
    category = item.get('category')
    if category == 'festivals':
        return False
    if category == 'movies':
        return item.get('sourceGroup') == 'tmdb' or announces_release(item.get('title', ''))
    if category in ('alerts', 'civic') and item.get('sourceGroup') not in LOCAL_SOURCES:
        return has_category_intent(category, f"{item.get('title', '')} {item.get('summary', '')}")
    return True


def refiled(item):
    """A story that an earlier run filed under its publisher's place, under its own."""
    publisher, location = item.get('source') or '', item.get('acquisitionLocation')
    # Notices and shop offers take their place from their own rules.
    if not location or item.get('category') in ('alerts', 'weather_alerts', 'civic', 'shopping') or not places_named_in(publisher):
        return item
    place = item_locality(f"{item.get('title', '')} {without_publisher(item.get('summary') or '', publisher)}", location, publisher)
    city = None if item['category'] == 'movies' else place['city']
    if (city, place['region']) == (item.get('city'), item.get('region')):
        return item
    return {**item, 'city': city, 'region': place['region']}


def redated(item):
    """A postponed film that an earlier run stored with its old date."""
    title, published = item.get('title') or '', item.get('publishedAt') or 0
    if item.get('category') != 'movies' or item.get('sourceGroup') == 'tmdb' or item.get('releaseStatus') or not postpones_release(title):
        return item
    venue = item.get('city') or item.get('region')
    start, end, confidence = extract_release_dates(title, item.get('summary') or '', published, venue)
    return {**item, 'eventStartAt': start, 'eventEndAt': end, 'dateConfidence': confidence,
            'eventDateKey': datetime.fromtimestamp(start / 1000, timezone.utc).date().isoformat() if start else None,
            'dateSource': 'title_or_summary' if start else 'none', 'datePrecision': 'day' if start else None,
            'expiryAt': derive_expiry(start, end, published, 'movies', venue), 'plannerEligible': False,
            **postponement(title, start, published)}


def corrected(item):
    """A stored story under the current place and date rules; the same object if nothing changes."""
    return refiled(redated(item))


# ── Main ──────────────────────────────────────────────────────────────────────
def main():
    ts = now_ms()
    existing = read_json(UP_AHEAD_PATH, {'schemaVersion': 1, 'fetchedAt': 0, 'contentHash': '', 'items': []})
    for pool in ('items', 'pendingItems'):
        existing[pool] = [moved for item in existing.get(pool, []) if still_admitted(item)
                          and ((moved := corrected(item)) is item or in_main_file(moved))]
    all_health = {}
    # Search results reach back a week. Stories already stored under a wrong place
    # or date are therefore moved here rather than waiting to be found again.
    new_items = [moved for item in stored_place_items() if still_admitted(item) and (moved := corrected(item)) is not item]

    previous_health = read_json(SOURCE_HEALTH_PATH, {}).get('sources', {})
    # Fixed public-source set, at most six concurrent requests and no browser
    # service. One slow city/category cannot starve the other categories.
    with ThreadPoolExecutor(max_workers=6) as pool:
        for items, health in pool.map(lambda args: fetch_category_items(*args, ts), jobs_for_run(previous_health)):
            all_health.update(health)
            new_items.extend(items)
        for items, health in pool.map(lambda source_id: collect_local_source(source_id, ts), LOCAL_SOURCES):
            all_health.update(health)
            new_items.extend(items)
        films = pool.submit(fetch_tmdb_releases, ts)
        alerts, health = collect_disaster_alerts(ts)
        all_health.update(health)
        new_items.extend(alerts)
        releases, health = films.result()
        new_items.extend(releases)
        if health:
            all_health['tmdb'] = health

    pictures = add_release_pictures([new_items, existing['items'], existing['pendingItems']], _safe_feed_parse)
    print(f'Release pictures: {len(pictures)}')

    # The combined file serves the home cities; their evidence must not be
    # weakened by a failed search for a city it does not carry.
    fetched = any(row['ok'] for row in all_health.values() if row.get('city') in HOME_CITIES)
    all_health = with_last_checks(all_health, previous_health, ts)
    main_health = {key: row for key, row in all_health.items()
                   if row.get('city') in HOME_CITIES or not (row.get('city') in FULL_CITIES or row.get('city') in STATE_GROUPS)}
    snapshot = merge_upahead_snapshot(existing, [item for item in new_items if in_main_file(item)], ts,
                                      fetched=fetched)
    snapshot['acquisitionSummary'] = acquisition_summary(main_health, ts)
    snapshot['sourceStatuses'] = {key: value for key, value in all_health.items() if key in LOCAL_SOURCES or key == DISASTER_SOURCE}
    places = publish_place_files(
        new_items, ts, statuses=snapshot['sourceStatuses'], admitted=still_admitted, seed=existing,
        acquisition=acquisition_summary(all_health, ts), pictures=pictures, refile=corrected)
    print(f"Place files: {sum(row['itemCount'] > 0 for row in places['places'])} of {len(places['places'])} have items")
    for category, row in snapshot['acquisitionSummary']['byCategory'].items():
        row['activeItems'] = snapshot['lifecycleSummary']['categoryCounts'].get(category, 0)
    deduped = snapshot['items']
    write_json(UP_AHEAD_PATH, snapshot)

    # Update source health
    # One row per configured source; no unbounded history table/service.
    existing_health = {'lastChecked': ts, 'sources': all_health}
    write_json(SOURCE_HEALTH_PATH, existing_health)

    eligible = snapshot['lifecycleSummary']['plannerEligibleByLifecycleCount']
    print(
        f'Done. total={len(deduped)}, plannerEligible={eligible}, '
        f'contentHash={snapshot["contentHash"]}'
    )


if __name__ == '__main__':
    main()
