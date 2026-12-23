"""Current public warnings from India's disaster authority (NDMA SACHET).

The feed lists every active and recent warning in the country. Each entry's CAP
document carries severity and expiry. A warning is filed under a listed city
only when it names that city's district; "41 districts of Uttar Pradesh" is
filed under the state. Everything else is left out.
"""
import re
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from hashlib import sha256
from html import unescape
from xml.etree import ElementTree

from upahead_local_collectors import DAY, HOUR, clean, read_public, zoned_time
from upahead_places import find_place, places_named_in, region_code

SOURCE_ID = 'ndma-sachet'
FEED = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml'
DETAIL = 'https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier='
MAX_DETAILS = 80
STATEWIDE_DISTRICTS = 10
SEVERITIES = ('Unknown', 'Minor', 'Moderate', 'Severe', 'Extreme')
# Districts whose name differs from the listed city. Aurangabad is also in Bihar.
DISTRICTS = {'Kochi': 'Ernakulam', 'Mangalore': 'Dakshina Kannada', 'Guwahati': 'Kamrup Metro(?:politan)?', 'Vijayawada': 'NTR',
             'Navi Mumbai': 'Thane', 'Bangalore': 'Bengaluru Urban', 'Aurangabad': 'Chhatrapati Sambhaji ?nagar'}
_CAP = '{urn:oasis:names:tc:emergency:cap:1.2}'


def feed_entries(value, ts):
    """(identifier, sent) for warnings of the last three days, newest first."""
    rows = re.findall(r'FetchXMLFile\?identifier=(\d+)"?>.*?((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} \w{3} \d{4} [\d:]+ GMT)', value, re.S)
    if not rows:
        raise ValueError('Disaster warning feed structure unavailable')
    entries = {}
    for identifier, sent in rows:
        at = int(parsedate_to_datetime(sent).timestamp() * 1000)
        if ts - 3 * DAY <= at <= ts + HOUR:
            entries.setdefault(identifier, at)
    return sorted(entries, key=entries.get, reverse=True)[:MAX_DETAILS]


def _cities(text):
    found = {place['name'] for place in places_named_in(text) if place['kind'] == 'city'}
    if 'Aurangabad' in found and not re.search('Maharashtra', text):
        found.discard('Aurangabad')
    return found | {city for city, district in DISTRICTS.items() if re.search(rf'\b{district}\b', text, re.I)}


def _text(node, name):
    return clean(node.findtext(_CAP + name) or '', 700)


def _notice_id(identifier, place):
    return f'{SOURCE_ID}:{identifier}:{place}'


def parse_warning(value, ts):
    """(items, replaced): one item per named city, or one for a whole state."""
    root = ElementTree.fromstring(value)
    if _text(root, 'status') != 'Actual' or _text(root, 'scope') != 'Public':
        return [], []
    infos = root.findall(_CAP + 'info')
    if not infos:
        raise ValueError('Warning content unavailable')
    info = next((row for row in infos if _text(row, 'language').lower().startswith('en')), infos[0])
    event, headline = _text(info, 'event'), _text(info, 'headline')
    areas = clean(' '.join(node.findtext(_CAP + 'areaDesc') or '' for row in infos for node in row.findall(_CAP + 'area')), 700)
    places = [(city, find_place(city), f'{event} warning for {city}') for city in sorted(_cities(f'{headline} {areas}'))]
    if not places:
        # Only a count such as "41 districts of Uttar Pradesh" describes a state.
        for count, name in re.findall(r'\b(\d+) districts of ([A-Z][A-Za-z ]+)', areas):
            state = find_place(name.strip())
            if state and state['kind'] == 'state' and int(count) >= STATEWIDE_DISTRICTS:
                places.append((state['name'], state, f"{event} warning for {count} districts of {state['name']}"))
    # CAP references are space-separated sender,identifier,sent triples.
    replaced = [_notice_id(parts[1], name) for reference in _text(root, 'references').split()
                for parts in [reference.split(',')] if len(parts) == 3 for name, _, _ in places]
    start = zoned_time(_text(info, 'onset')) or zoned_time(_text(info, 'effective'))
    end = zoned_time(_text(info, 'expires'))
    if _text(root, 'msgType') == 'Cancel' or not start or not end or not event or end <= max(start, ts) or start > ts + 7 * DAY:
        return [], replaced
    identifier, severity = _text(root, 'identifier'), _text(info, 'severity')
    items = []
    for name, place, title in places:
        notice = _notice_id(identifier, name)
        city = name if place['kind'] == 'city' else None
        items.append(dict(
            id=sha256(notice.encode()).hexdigest()[:24], occurrenceId=notice, title=title, summary=headline or areas,
            url=DETAIL + re.sub(r'\D', '', identifier.split('_')[0]), source='NDMA SACHET', sourceGroup=SOURCE_ID,
            sourceUrl='https://sachet.ndma.gov.in/', sourceAuthority='official', issuedBy=_text(root, 'sender'),
            category='weather_alerts', severity=severity if severity in SEVERITIES else 'Unknown', hazard=event,
            city=city, region=region_code(place), affectedLocations=[city] if city else [], affectedScope=None if city else 'statewide',
            publishedAt=zoned_time(_text(root, 'sent')), eventStartAt=start, eventEndAt=end, expiryAt=end, datePrecision='time',
            dateConfidence='exact', dateSource='structured_source', observedAt=ts, venue=areas[:300], suppressionReason=None,
            displayEligible=True, plannerEligible=True, actionabilityScore=0.9, localityScore=1, language='en'))
    return items, replaced


def current_warnings(results, ts):
    """Drop replaced warnings, and any that a stronger, longer one fully covers."""
    replaced = {notice for _, notices in results for notice in notices}
    found = [item for items, _ in results for item in items if item['occurrenceId'] not in replaced]
    rank = lambda item: (SEVERITIES.index(item['severity']), item['expiryAt'], item['publishedAt'] or 0, item['id'])
    same = lambda a, b: (a['hazard'], a['city'], a['region']) == (b['hazard'], b['city'], b['region'])
    current = [item for item in found if not any(
        same(item, other) and rank(other) > rank(item) and other['expiryAt'] >= item['expiryAt']
        and other['eventStartAt'] <= max(ts, item['eventStartAt']) for other in found)]
    return current, [dict(id=sha256(notice.encode()).hexdigest()[:24], category='weather_alerts', expiryAt=ts - 1, observedAt=ts,
                          suppressionReason='Replaced or cancelled official warning', retireOccurrenceId=notice) for notice in sorted(replaced)]


def collect_disaster_alerts(ts, read=read_public):
    health = dict(category='weather_alerts', city=None, source='NDMA SACHET', url=FEED, checkedAt=ts, ok=False, items=0)
    try:
        entries = feed_entries(unescape(read(FEED).decode('utf-8', errors='replace')), ts)
        def warning(identifier):
            try:
                return parse_warning(read(DETAIL + identifier), ts)
            except Exception:
                return None
        # Four at a time keeps the feed's load low and the job short.
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(warning, entries))
        failed = results.count(None)
        if entries and failed > len(entries) / 4:
            raise ValueError(f'{failed} of {len(entries)} warnings could not be read')
        items, retired = current_warnings([row for row in results if row], ts)
        health.update(ok=True, items=len(items), lastSuccess=ts, status='active' if items else 'checked_empty', unreadable=failed,
                      message=f'{len(items)} current warning(s) for listed cities and states, from {len(entries)} recent notices.')
        return items + retired, {SOURCE_ID: health}
    except Exception as error:
        health.update(status='unavailable', error=str(error)[:300], message='Source could not be verified at this check.')
        return [], {SOURCE_ID: health}
