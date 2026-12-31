"""Publish one Up Ahead file per city and per country.

`up_ahead.json` keeps serving installed apps and the home cities. A reader who
picks other cities downloads the manifest, their country file and their cities.
Each file goes through the same merge, expiry and size rules as the main one.
"""
import json
from pathlib import Path

from enrich_upahead_contract import lifecycle_for_item, merge_upahead_snapshot
from prefetch_common import DAY_MS, read_json
from upahead_places import CITIES, find_place

FOLDER = 'public/data/up_ahead'
HOME_CITIES = tuple(name for name, row in CITIES.items() if row.get('home'))
SCHEMA_VERSION = 1
# An unchanged file is rewritten once a day, so its stored clocks stay recent.
REWRITE_AFTER_MS = DAY_MS
_VOLATILE = ('observedAt', 'lifecycle', 'fetchedAt')


def _files():
    rows = [dict(id=country.lower(), name=country, kind='country') for country in ('India', 'Oman')]
    return rows + [dict(id=row['key'].replace('_', '-'), name=row['name'], kind='city', coverage=row['coverage'])
                   for row in CITIES.values()]


FILES = _files()
_ID_BY_NAME = {row['name']: row['id'] for row in FILES}


def file_ids_for(item):
    """Files an item belongs to; none for a city outside the supported list."""
    if item.get('city'):
        place = find_place(item['city'])
        if place and place['kind'] == 'city':
            return [_ID_BY_NAME[place['name']]]
        if not place:
            return []
        return [place['country'].lower()]
    place = find_place(item.get('region'))
    return [place['country'].lower()] if place else ['india', 'oman']


def in_main_file(item):
    """The combined file keeps its established scope: home cities and national items."""
    place = find_place(item.get('city')) or find_place(item.get('region'))
    if not place or place['kind'] == 'country':
        return True
    return place['name'] in HOME_CITIES if place['kind'] == 'city' else place['state'] in ('Tamil Nadu', 'Muscat Governorate')


def _stable(snapshot):
    return json.dumps([[{key: value for key, value in item.items() if key not in _VOLATILE} for item in snapshot.get(pool, [])]
                       for pool in ('items', 'pendingItems')] + [snapshot.get('retiredOccurrences', [])], sort_keys=True, ensure_ascii=False)


def _write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


def stored_place_items(folder=FOLDER):
    """Every item in the published place files."""
    files = (read_json(str(Path(folder) / f"{row['id']}.json"), None) or {} for row in FILES)
    return [item for file in files for pool in ('items', 'pendingItems') for item in file.get(pool, [])]


def publish_place_files(incoming, ts, *, acquisition, statuses, admitted, seed=None, pictures=None, refile=None, folder=FOLDER):
    """Merge new items into each place file and return the manifest.

    `seed` is the combined snapshot. It fills a place's first file, so the home
    cities do not lose events that were found on an earlier day. `pictures` holds
    the pictures found later for stories that a file already carries. `refile`
    corrects the place of a stored item, which leaves a file it no longer fits.
    """
    folder = Path(folder)
    incoming_by_file, seed_by_file = {}, {}
    for source, target in ((incoming, incoming_by_file), ([*(seed or {}).get('items', []), *(seed or {}).get('pendingItems', [])], seed_by_file)):
        for item in source:
            for file_id in file_ids_for(item):
                target.setdefault(file_id, []).append(item)
    manifest = dict(schemaVersion=SCHEMA_VERSION, fetchedAt=ts, places=[], acquisitionSummary=acquisition, sourceStatuses=statuses)
    for row in FILES:
        path = folder / f"{row['id']}.json"
        previous = read_json(str(path), None)
        base = previous or dict(items=seed_by_file.get(row['id'], []))
        base = {**base, **{pool: [item for item in map(refile or (lambda item: item), filter(admitted, base.get(pool, [])))
                                  if row['id'] in file_ids_for(item)] for pool in ('items', 'pendingItems')}}
        for item in (*base['items'], *base['pendingItems']):
            if not item.get('imageUrl') and item['id'] in (pictures or {}):
                item['imageUrl'] = pictures[item['id']]
        merged = merge_upahead_snapshot(base, incoming_by_file.get(row['id'], []), ts, fetched=True)
        place = dict(schemaVersion=SCHEMA_VERSION, place=row['id'], fetchedAt=ts, items=merged['items'],
                     pendingItems=merged['pendingItems'], retiredRevisions=merged.get('retiredRevisions', []),
                     retiredOccurrences=merged.get('retiredOccurrences', []))
        if not previous or _stable(previous) != _stable(place) or ts - previous.get('fetchedAt', 0) > REWRITE_AFTER_MS:
            _write(path, place)
        manifest['places'].append({**row, 'path': path.name, 'itemCount': len(place['items']) + len(place['pendingItems'])})
    _write(folder / 'manifest.json', manifest)
    return manifest


def validate_place_files(ts, folder=FOLDER, max_age_ms=12 * 3_600_000):
    """Structural errors that must stop a publication."""
    folder, errors = Path(folder), []
    manifest = read_json(str(folder / 'manifest.json'), None)
    if not isinstance(manifest, dict) or manifest.get('schemaVersion') != SCHEMA_VERSION:
        return ['Place manifest is missing or unsupported']
    if not -300_000 <= ts - manifest.get('fetchedAt', 0) <= max_age_ms:
        errors.append('Place manifest is stale or future-dated')
    if [row.get('id') for row in manifest.get('places', [])] != [row['id'] for row in FILES]:
        errors.append('Place manifest does not list every supported place')
    for row in manifest.get('places', []):
        snapshot = read_json(str(folder / row['path']), None)
        if not isinstance(snapshot, dict) or snapshot.get('place') != row['id']:
            errors.append(f"{row['id']}: file is missing or belongs to another place")
            continue
        rows = [*snapshot['items'], *snapshot['pendingItems']]
        if len(rows) != row['itemCount']:
            errors.append(f"{row['id']}: item count disagrees with the manifest")
        if any(row['id'] not in file_ids_for(item) for item in rows):
            errors.append(f"{row['id']}: contains an item for another place")
        if ts - manifest['fetchedAt'] < 300_000 and any(not lifecycle_for_item(item, manifest['fetchedAt'])['isActionValid'] for item in rows):
            errors.append(f"{row['id']}: contains an expired item")
    return errors
