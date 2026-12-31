"""Local alert/retailer scope. A discovery query is never location evidence."""
import json
import re
from pathlib import Path
from urllib.parse import urlparse

from upahead_places import CITIES, find_place, places_named_in

SOURCES = json.loads((Path(__file__).resolve().parents[1] / 'src/config/upAheadLocalSources.json').read_text(encoding='utf-8'))


def _serves(cities, city):
    """A shop serves a listed city, or every city of a listed state or country."""
    place = find_place(city)
    return city in cities or bool(place) and (place['country'] in cities or place['state'] in cities)


def has_word(text, value):
    return bool(re.search(r'\b' + re.escape(value) + r'\b', text, re.I))


def explicit_city(text, expected=None):
    """The city a text names; only the expected one when a city was searched."""
    named = [place['name'] for place in places_named_in(text) if place['kind'] == 'city']
    return next((city for city in named if expected not in CITIES or city == expected), None)


def classify_retail_offer(text, source_url='', acquisition_location='', place_text=None):
    """Only named retailers/markets/channels; no unsupported branch assignments.

    `place_text` is the text without its publisher, whose name can hold a city."""
    if re.search(r'\b(usa|united states|united kingdom|uae|dubai|abu dhabi|saudi arabia|riyadh|qatar|doha|bahrain|kuwait)\b', text, re.I):
        return None
    hostname = (urlparse(source_url).hostname or '').removeprefix('www.')
    # Shops that trade only in India need no other evidence of the country.
    indian_shop = any(row.get('onlyIndia') and has_word(text, alias) for row in SOURCES['retailers'] for alias in row['aliases'])
    india = bool(indian_shop or re.search(r'\b(india|indian|chennai|madras|flipkart)\b', text, re.I)
                 or re.search(r'amazon\.in|aboutamazon\.in|luluhypermarket\.in', source_url))
    oman = bool(re.search(r'\b(oman|muscat|seeb|ghubrah|mawaleh)\b', text, re.I)
                or re.search(r'hypermax\.com\.om|oman\.sharafdg\.com|/en-om(?:/|$)', source_url))
    market = 'india' if india else 'oman' if oman else None
    if not market:
        return None
    retailer = next((row for row in SOURCES['retailers'] if row['market'] == market and (
        any(has_word(text, alias) for alias in row['aliases']) or any(hostname == domain or hostname.endswith('.' + domain) for domain in row['domains']))), None)
    if not retailer:
        return None
    city = explicit_city(text if place_text is None else place_text)
    if city and not _serves(retailer['cities'], city):
        return None
    online_only = bool(re.search(r'\b(online.only|online exclusive|app.only|website.only)\b', text, re.I))
    offline_only = bool(re.search(r'\b(in.store.only|instore.only|stores.only)\b', text, re.I))
    online = 'online' in retailer['channels'] and not offline_only and (
        retailer['id'] in ('amazon-in', 'flipkart-in') or retailer.get('onlyIndia') or re.search(r'\b(online|website|app|delivery)\b', text, re.I))
    nationwide = market == 'oman' and bool(re.search(r'\b(across oman|all oman stores|all stores in oman)\b', text, re.I))
    offline = 'offline' in retailer['channels'] and not online_only and (
        city in retailer['cities'] or nationwide or retailer.get('onlyIndia'))
    # A channel-specific search does not move an in-store promotion into online.
    # An Indian chain's sale runs in its shops too, whichever search found it.
    if acquisition_location.startswith('online-') and not retailer.get('onlyIndia'):
        offline = False
    elif acquisition_location in CITIES:
        online = False
    if not online and not offline:
        return None
    return dict(retailerId=retailer['id'], offerMarket=market,
                offerChannel='both' if online and offline else 'online' if online else 'offline',
                city=city, affectedScope='countrywide' if nationwide else None)


# "IndiGo offers refunds" and "SpiceJet stake sale" are company news, not fares.
FARE_SALE = re.compile(r'\b(?:sale|special fares?|discounted (?:fares?|tickets?)|discounts? on (?:\w+ ){0,3}(?:fares?|flights?|tickets?|bookings?))\b'
                       r'|\bfares? (?:from|starting|start|at)\b.{0,20}(?:₹|\brs\b|\binr\b|\bomr\b)|\d+%\s*(?:off|discount)', re.I)
COMPANY_NEWS = re.compile(r'\b(?:shares?|stake|stock|acqui\w+|bid(?:der)?s?|aircraft (?:parts|sale)|govt|government|disinvestment|cancel\w*|refunds?|'
                          r'outage|disruptions?|soar\w*|fir|staff|revive|lease|sale of|for sale|unauthori[sz]ed)\b', re.I)
# The same list as the Offers tab. `match` is a stricter spelling: the airline
# writes "IndiGo", while "Indigo" is also a car, a colour and a band.
AIRLINE_ROWS = json.loads((Path(__file__).resolve().parents[1] / 'src/config/airlines.json').read_text(encoding='utf-8'))['airlines']
AIRLINES = re.compile(r'\b(?:' + '|'.join(
    [row['match'] for row in AIRLINE_ROWS if row.get('match')]
    + ['(?i:' + re.escape(name) + ')' for row in AIRLINE_ROWS if not row.get('match') for name in (row['name'], *row.get('aliases', ()))]) + r')\b')


def airline_names(group):
    """The short names to search for. An airline that does not fly has no sale."""
    names = [min((row['name'], *row.get('aliases', ())), key=len) for row in AIRLINE_ROWS
             if row['group'] == group and not row.get('suspended')]
    # "Air India" already finds "Air India Express".
    return [name for name in names if not any(name.startswith(other + ' ') for other in names)]


def announces_fare_sale(text):
    text = re.sub(r'united arab emirates', ' ', text, flags=re.I)
    return bool(AIRLINES.search(text) and FARE_SALE.search(text) and not COMPANY_NEWS.search(text))


def source_authority(source_url):
    hostname = urlparse(source_url).hostname or ''
    domains = [urlparse(row['url']).hostname for row in SOURCES['alerts']]
    return 'official' if any(hostname == domain or hostname.endswith('.' + domain) for domain in domains) else 'news_report'
