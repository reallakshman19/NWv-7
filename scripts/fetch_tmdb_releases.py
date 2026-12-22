"""Film releases from TMDB: one item per film, in the film's own language.

Needs TMDB_API_KEY (a GitHub secret). Without it the news articles still work.
Dates are the Indian release dates: cinema, then streaming. Platforms come from
TMDB's watch providers (JustWatch), which must be credited in the app.
"""
from __future__ import annotations

import os
import time
from datetime import datetime, timedelta, timezone

import requests

BASE = 'https://api.themoviedb.org/3'
IMAGE = 'https://image.tmdb.org/t/p/w300'
DAY_MS = 86_400_000
PAST_DAYS, AHEAD_DAYS = 14, 90
# Original language, label and how many films to look up in full.
LANGUAGES = {'ta': ('Tamil', 14), 'ml': ('Malayalam', 12), 'te': ('Telugu', 12), 'hi': ('Hindi', 14),
             'kn': ('Kannada', 8), 'bn': ('Bengali', 6), 'mr': ('Marathi', 6), 'en': ('English', 12)}
CINEMA, STREAMING = (2, 3), (4,)


def _get(path, **params):
    try:
        response = requests.get(BASE + path, params={**params, 'api_key': os.environ['TMDB_API_KEY']}, timeout=12)
    except requests.RequestException as error:
        raise RuntimeError(f'TMDB {type(error).__name__}') from None
    if not response.ok:
        # Never print the address: it carries the key.
        raise RuntimeError(f'TMDB HTTP {response.status_code}')
    return response.json()


def _day_ms(value):
    """Midnight in India of a release date, which TMDB gives as a plain day."""
    day = datetime.strptime(value[:10], '%Y-%m-%d').replace(tzinfo=timezone(timedelta(hours=5, minutes=30)))
    return int(day.timestamp() * 1000)


def release_item(film, ts):
    """A film's next (or latest) Indian release inside the window, or None."""
    language = film.get('original_language')
    if language not in LANGUAGES or film.get('adult') or not film.get('title'):
        return None
    rows = next((row['release_dates'] for row in film.get('release_dates', {}).get('results', []) if row.get('iso_3166_1') == 'IN'), [])
    dates = {kind: sorted({row['release_date'][:10] for row in rows if row.get('type') in types and row.get('release_date')})
             for kind, types in (('cinema', CINEMA), ('streaming', STREAMING))}
    inside = [(day, kind) for kind, days in dates.items() for day in days
              if ts - PAST_DAYS * DAY_MS <= _day_ms(day) <= ts + AHEAD_DAYS * DAY_MS]
    if not inside:
        return None
    # The next date matters most; without one, the latest that has passed.
    ahead = [row for row in inside if _day_ms(row[0]) + DAY_MS > ts]
    day, kind = min(ahead) if ahead else max(inside)
    providers = film.get('watch/providers', {}).get('results', {}).get('IN', {}).get('flatrate', [])
    platforms = [row['provider_name'] for row in providers if row.get('provider_name')][:4]
    start = _day_ms(day)
    label = LANGUAGES[language][0]
    notes = [f"{label} film. {'In cinemas' if kind == 'cinema' else 'Streaming'} from {day} in India."]
    if platforms:
        notes.append(f"Streaming on {', '.join(platforms)}.")
    return {
        'id': f"tmdb-{film['id']}", 'title': film['title'], 'summary': ' '.join([*notes, (film.get('overview') or '')[:300]]).strip(),
        'url': f"https://www.themoviedb.org/movie/{film['id']}", 'source': 'TMDB', 'sourceGroup': 'tmdb', 'category': 'movies',
        'publishedAt': ts, 'eventStartAt': start, 'eventEndAt': None, 'eventDateKey': day, 'datePrecision': 'day',
        'expiryAt': start + (PAST_DAYS + 1) * DAY_MS, 'dateConfidence': 'exact', 'dateSource': 'tmdb_api',
        'filmLanguage': language, 'releaseFormats': sorted({kind, *(['streaming'] if platforms else [])}), 'platforms': platforms,
        'city': None, 'region': 'india', 'localityScore': 0.6, 'posterUrl': IMAGE + film['poster_path'] if film.get('poster_path') else None,
        'plannerEligible': start + DAY_MS > ts, 'suppressionReason': None, 'actionabilityScore': 0.7, 'language': 'en',
    }


def fetch_tmdb_releases(ts=None, get=_get):
    """(items, health). Health is None when no key is set."""
    if get is _get and not os.environ.get('TMDB_API_KEY'):
        print('  [tmdb] TMDB_API_KEY not set — skipping TMDB fetch')
        return [], None
    ts = ts or int(time.time() * 1000)
    day = lambda offset: datetime.fromtimestamp(ts / 1000 + offset * 86400, timezone.utc).date().isoformat()
    films, failures = {}, []
    for language, (label, limit) in LANGUAGES.items():
        try:
            found = get('/discover/movie', region='IN', with_original_language=language, with_release_type='2|3|4', sort_by='popularity.desc',
                        include_adult='false', page=1, **{'release_date.gte': day(-PAST_DAYS), 'release_date.lte': day(AHEAD_DAYS)})['results']
            for row in found[:limit]:
                films.setdefault(row['id'], None)
        except Exception as error:
            failures.append(f'{label}: {error}')
    for film_id in films:
        try:
            films[film_id] = release_item(get(f'/movie/{film_id}', append_to_response='release_dates,watch/providers'), ts)
        except Exception as error:
            failures.append(f'film {film_id}: {error}')
    items = sorted(filter(None, films.values()), key=lambda item: item['eventStartAt'])
    print(f'  [tmdb] {len(items)} releases from {len(films)} films, {len(failures)} failures')
    health = {'category': 'movies', 'ok': bool(items) or not failures, 'items': len(items), 'checkedAt': ts}
    if health['ok']:
        health['lastSuccess'] = ts
    if failures:
        health['error'] = '; '.join(failures[:3])[:300]
    return items, health
