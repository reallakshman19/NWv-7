"""The place list shared with the site: src/config/upAheadPlaces.json."""
import json
import re
from pathlib import Path

PLACES = json.loads((Path(__file__).resolve().parents[1] / 'src/config/upAheadPlaces.json').read_text(encoding='utf-8'))
CITIES = {row['name']: row for row in PLACES['cities']}
_OFFSETS = {row['name']: row['offsetMinutes'] for row in PLACES['countries']}


def _clean(value):
    return re.sub(r'[\s_-]+', ' ', str(value or '').lower()).strip()


_LOOKUP = {}
# Cities first: "Delhi" and "Chandigarh" are better known as cities.
for _kind, _rows in (('city', PLACES['cities']), ('state', PLACES['states']), ('country', PLACES['countries'])):
    for _row in _rows:
        _place = dict(kind=_kind, name=_row['name'], code=_row.get('code'), country=_row.get('country', _row['name']),
                      state=_row.get('state', _row['name'] if _kind == 'state' else None))
        for _name in (_row.get('key'), _row['name'], _row.get('code'), *_row['aliases']):
            if _name:
                _LOOKUP.setdefault(_clean(_name), _place)

STATE_CODES = {row['name']: row['code'] for row in PLACES['states']}
_ELSEWHERE = {_clean(name): name for name in PLACES['elsewhere']}
_NAMES = re.compile(r'\b(?:' + '|'.join(re.escape(name).replace(r'\ ', r'[\s-]+') for name in sorted(
    [name for name, place in _LOOKUP.items() if len(name) > 2 and place['kind'] != 'country'] + list(_ELSEWHERE),
    key=len, reverse=True)) + r')\b', re.IGNORECASE)


def find_place(value):
    return _LOOKUP.get(_clean(value))


def offset_minutes(value):
    """Clock of a city, state or country; None when the place is unknown."""
    place = find_place(value)
    return _OFFSETS[place['country']] if place else None


def places_named_in(text):
    """Cities and states named in a text, in order. Foreign cities have kind 'elsewhere'."""
    found = []
    for match in _NAMES.findall(text or ''):
        place = find_place(match) or dict(kind='elsewhere', name=_ELSEWHERE[_clean(match)], country=None, state=None)
        if place not in found:
            found.append(place)
    return found


def region_code(place):
    """Published region of a city or state: its state in India, the country in Oman."""
    if not place or place['country'] is None:
        return None
    if place['country'] != 'India' or place['kind'] == 'country':
        return place['country'].lower()
    return STATE_CODES[place['state']]
