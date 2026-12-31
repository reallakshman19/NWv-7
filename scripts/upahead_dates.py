"""Date/range extraction anchored to the source publication date.

Wire timestamps carry calendar days in UTC. Known venues determine the calendar
for relative dates. Unknown event dates never become the fetch timestamp.
"""
import json
import re
from datetime import datetime, timezone, timedelta
from html import unescape
from pathlib import Path

from upahead_places import offset_minutes

_CONFIG = Path(__file__).resolve().parents[1] / 'config'
_CONTENT_RULES = json.loads((_CONFIG / 'upahead_content_rules.json').read_text(encoding='utf-8'))

MONTHS = ('january', 'february', 'march', 'april', 'may', 'june',
          'july', 'august', 'september', 'october', 'november', 'december')
MONTH_MAP = {name: index + 1 for index, name in enumerate(MONTHS)}
MONTH_MAP.update({name[:3]: index + 1 for index, name in enumerate(MONTHS)})
MONTH_MAP['sept'] = 9
MONTH = r'(?:' + '|'.join(sorted(MONTH_MAP, key=len, reverse=True)) + r')\.?'
DAY = r'\d{1,2}(?:st|nd|rd|th)?'
SEP = r'\s*(?:to|through|until|[–—-])\s*'
MDY = rf'{MONTH}[-\s]+{DAY}(?:[,\s-]+\d{{4}})?'
DMY = rf'{DAY}[-\s]+{MONTH}(?:[,\s-]+\d{{4}})?'
ISO = r'\d{4}-\d{1,2}-\d{1,2}'
# A dotted date needs its full year: "10.30" is a time and "2.0" a version.
NUM = r'\d{1,2}(?:/\d{1,2}(?:/(?:\d{4}|\d{2}))?|-\d{1,2}-(?:\d{4}|\d{2})|\.\d{1,2}\.20\d{2})'
TOKEN = rf'(?:{ISO}|{MDY}|{DMY}|{NUM})'
WEEKDAYS = ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')
_RELEASE_HEADLINE = re.compile(_CONTENT_RULES['releaseHeadline'], re.IGNORECASE)
_PROMOTIONAL = re.compile(_CONTENT_RULES['promotionalMaterial'], re.IGNORECASE)
_RELEASE_LIST = re.compile(_CONTENT_RULES['releaseList'], re.IGNORECASE)
_DELAY = '(?:' + '|'.join(_CONTENT_RULES['postponed']) + ')'
_POSTPONED = re.compile(_DELAY, re.IGNORECASE)
_POSTPONED_ASIDES, _POSTPONED_ELSEWHERE = (
    re.compile('|'.join(f'(?:{rule})' for rule in _CONTENT_RULES[name]).replace('{delay}', _DELAY), re.IGNORECASE)
    for name in ('postponedAsides', 'postponedElsewhere'))
# Phrases that give the day a postponed film should have opened, then those that give its new day.
_OLD_DATE = re.compile(
    rf'(?P<delay>{_DELAY})(?P<gap>(?:\s+[^\s,;:]+){{0,3}}?)\s+from\s+(?:its\s+|the\s+)?(?:[^\s,;:]+\s+){{0,3}}?{TOKEN}'
    rf"|\b(?:was|were|original(?:ly)?|earlier|initial(?:ly)?|intended|planned|previous(?:ly)?|ahead\s+of|before|instead\s+of|not|won['’]t)\b"
    rf'(?:\s+[^\s,;:]+){{0,6}}?\s+{TOKEN}', re.IGNORECASE)
_NEW_DATE = re.compile(
    rf'{_DELAY}(?:\s+(?:again|further|yet|once|more|back|its|the|ott|theatrical|release|premiere|date|film|movie)){{0,5}}'
    rf'\s+(?:to|till|until|for)\s+(?:release\s+on\s+)?(?P<a>{TOKEN})'
    rf'|\b(?:new|revised|fresh)\s+(?:(?:ott|theatrical|release|premiere)\s+)*date\b[^.;]{{0,50}}?(?<![\w/-])(?P<b>{TOKEN})'
    rf'|\b(?:now|will|to)\s+(?:now\s+|be\s+|to\s+)*(?:releas|hit|arriv|premier|stream|com|open|land)\w*(?:\s+[^\s,;.]+){{0,6}}?\s+(?P<c>{TOKEN})'
    rf'|\b(?:mov|shift|push)(?:e|es|ed|s)?\s+(?:[^\s,;]+\s+){{0,4}}?to\s+(?P<d>{TOKEN})', re.IGNORECASE)
PUBLISHER_DATE_LABEL = re.compile(
    r'(^|\s-\s+|[–—|•]\s*)(?:india|business|tamil nadu|oman)\s+today(?=\s*(?:$|\s-\s+|[–—|•]))',
    re.IGNORECASE,
)


def event_zone(location):
    """Clock of a city, state or country. Neither India nor Oman changes its clocks."""
    minutes = offset_minutes(location)
    return None if minutes is None else timezone(timedelta(minutes=minutes))


def event_day_boundary(day_ms, location):
    """Convert a wire day key into the instant of midnight in the venue."""
    day = datetime.fromtimestamp(day_ms / 1000, tz=timezone.utc)
    return int(day.replace(tzinfo=event_zone(location) or timezone.utc).timestamp() * 1000)


def _calendar_date(year, month, day, ref):
    if year:
        return datetime(int(year), month, int(day), tzinfo=timezone.utc)
    # Nearest year handles December/January without resurrecting an expired
    # November occurrence as next year's event.
    candidates = []
    for candidate_year in (ref.year - 1, ref.year, ref.year + 1):
        try:
            candidates.append(datetime(candidate_year, month, int(day), tzinfo=timezone.utc))
        except ValueError:
            pass
    if not candidates:
        raise ValueError('Invalid calendar date')
    return min(candidates, key=lambda date: abs((date - ref).total_seconds()))


def _parse_date(token, ref):
    token = re.sub(r'(\d)(?:st|nd|rd|th)\b', r'\1', token.lower())
    token = re.sub(r'(?<=\d)\.(?=\d)', '/', token).replace('.', '')
    if re.fullmatch(ISO, token):
        return datetime.strptime(token, '%Y-%m-%d').replace(tzinfo=timezone.utc), True
    numeric = re.fullmatch(r'(\d{1,2})([/-])(\d{1,2})(?:\2(\d{4}|\d{2}))?', token)
    if numeric:
        day, sep, month, year = numeric.groups()
        explicit = bool(year and len(year) == 4)
        if year and len(year) == 2:
            year = '20' + year
        return _calendar_date(year, int(month), day, ref), explicit
    match = re.fullmatch(rf'({MONTH})[-\s]+(\d{{1,2}})(?:[,\s-]+(\d{{4}}))?', token)
    if match:
        month, day, year = match.groups()
    else:
        match = re.fullmatch(rf'(\d{{1,2}})[-\s]+({MONTH})(?:[,\s-]+(\d{{4}}))?', token)
        if not match:
            raise ValueError('Unrecognised date')
        day, month, year = match.groups()
    return _calendar_date(year, MONTH_MAP[month], day, ref), bool(year)


def extract_event_dates(text, ref_ts, location=None):
    ref = datetime.fromtimestamp(ref_ts / 1000, tz=timezone.utc)
    zone = event_zone(location)
    if zone:
        date = ref.astimezone(zone).date()
        ref = datetime(date.year, date.month, date.day, tzinfo=timezone.utc)
    text = PUBLISHER_DATE_LABEL.sub(r'\1', re.sub(r'<[^>]+>', ' ', unescape(text or ''))).lower()
    # Expand ranges that share a month/year before parsing both endpoints.
    text = re.sub(rf'\b({MONTH})\s+({DAY}){SEP}({DAY})(,?\s+\d{{4}})?\b',
                  lambda m: f'{m[1]} {m[2]}{m[4] or ""} to {m[1]} {m[3]}{m[4] or ""}', text)
    text = re.sub(rf'\b({DAY}){SEP}({DAY})\s+({MONTH})(\s+\d{{4}})?\b',
                  lambda m: f'{m[1]} {m[3]}{m[4] or ""} to {m[2]} {m[3]}{m[4] or ""}', text)
    for match in re.finditer(rf'(?<![\w/-])({TOKEN}){SEP}({TOKEN})(?![\w/-])', text):
        try:
            start, start_year = _parse_date(match[1], ref)
            end, end_year = _parse_date(match[2], start)
            if end_year and not start_year:
                start, _ = _parse_date(match[1], end)
            if end < start and not end_year and start.month == 12 and end.month == 1:
                end = end.replace(year=start.year + 1)
            if start <= end and (end - start).days <= 366:
                return int(start.timestamp() * 1000), int((end + timedelta(days=1)).timestamp() * 1000), 'range'
        except ValueError:
            return None, None, 'unknown'
        return None, None, 'unknown'  # Never degrade a malformed range into a single date.
    for match in re.finditer(rf'(?<![\w/-]){TOKEN}(?![\w/-])', text):
        try:
            date, explicit_year = _parse_date(match[0], ref)
            return int(date.timestamp() * 1000), None, 'exact' if explicit_year else 'inferred'
        except ValueError:
            return None, None, 'unknown'
    weekend = re.search(r'\b(this|next) weekend\b', text)
    if weekend:
        days = (5 - ref.weekday()) % 7
        if weekend[1] == 'this' and ref.weekday() == 6:
            days = -1
        if weekend[1] == 'next' and days == 0:
            days = 7
        start = (ref + timedelta(days=days)).replace(hour=0, minute=0, second=0, microsecond=0)
        return int(start.timestamp() * 1000), int((start + timedelta(days=2)).timestamp() * 1000), 'range'
    relative = re.search(r'\b(today|tomorrow|(?:this|next)\s+(?:' + '|'.join(WEEKDAYS) + r'))\b', text)
    if relative:
        word = relative[0]
        if word in ('today', 'tomorrow'):
            days = 1 if word == 'tomorrow' else 0
        else:
            prefix, weekday = word.split()
            days = (WEEKDAYS.index(weekday) - ref.weekday()) % 7
            if prefix == 'next' and days == 0:
                days = 7
        date = (ref + timedelta(days=days)).replace(hour=0, minute=0, second=0, microsecond=0)
        return int(date.timestamp() * 1000), None, 'inferred'
    return None, None, 'unknown'


def extract_event_date(text, ref_ts):
    """Compatibility for callers needing only the start date."""
    start, _end, confidence = extract_event_dates(text, ref_ts)
    return start, confidence


def announces_release(title):
    """Whether a headline is about a release, not a trailer, song or actor."""
    return bool(_RELEASE_HEADLINE.search(_PROMOTIONAL.sub(' ', unescape(title or ''))))


def own_headline(title):
    """The headline without denied delays, trailer delays or another film's delay."""
    text = _POSTPONED_ASIDES.sub(' ', unescape(title or ''))
    rest = _POSTPONED_ELSEWHERE.sub(' ', text)
    return rest if announces_release(rest) else text


def postpones_release(title):
    """Whether a headline says that its own film is postponed."""
    return bool(_POSTPONED.search(own_headline(title))) and not _RELEASE_LIST.search(title)


def _new_release_date(title, ref_ts, location):
    """The new day that a postponed film's headline gives, never the old one."""
    headline = _OLD_DATE.sub(lambda match: (match['delay'] or '') + (match['gap'] or ' '), own_headline(title))
    match = _NEW_DATE.search(headline)
    return extract_event_dates(next(filter(None, match.groups())), ref_ts, location) if match else (None, None, 'unknown')


def extract_release_dates(title, summary, ref_ts, location=None):
    """Date a film only from its release wording.

    The headline must announce a release. Its own date wins; otherwise the date
    must be in a summary sentence that also speaks of the release.
    """
    if not announces_release(title):
        return None, None, 'unknown'
    if postpones_release(title):
        return _new_release_date(title, ref_ts, location)
    # A clause about another film's delay can carry that film's date.
    title = own_headline(title)
    # Drop the date that belongs to a trailer or song together with its phrase.
    headline = re.sub(rf'(?:{_PROMOTIONAL.pattern})\s*{TOKEN}', ' ', title, flags=re.IGNORECASE)
    found = extract_event_dates(headline, ref_ts, location)
    if found[0]:
        return found
    for sentence in re.split(r'(?<=[a-z0-9)][.!?])\s+(?=[A-Z])', summary or ''):
        if announces_release(sentence):
            found = extract_event_dates(sentence, ref_ts, location)
            if found[0]:
                return found
    return None, None, 'unknown'
