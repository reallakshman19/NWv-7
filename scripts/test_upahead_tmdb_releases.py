"""TMDB releases: one item per film, Indian dates, no key in any output."""
import io
import os
from contextlib import redirect_stdout
from datetime import datetime
from unittest import TestCase
from unittest.mock import patch

import fetch_tmdb_releases as tmdb

NOW = int(datetime.fromisoformat('2026-12-22T06:00:00+00:00').timestamp() * 1000)


def film(number=1, language='ta', rows=((3, '2026-12-25'),), country='IN', providers=(), **extra):
    return {'id': number, 'title': f'Film {number}', 'original_language': language, 'overview': 'Story.', 'poster_path': '/p.jpg',
            'release_dates': {'results': [{'iso_3166_1': country, 'release_dates': [{'type': kind, 'release_date': f'{day}T00:00:00.000Z'} for kind, day in rows]}]},
            'watch/providers': {'results': {'IN': {'flatrate': [{'provider_name': name} for name in providers]}}}, **extra}


class TmdbReleaseTests(TestCase):
    def test_language_format_and_platform_come_from_the_film(self):
        item = tmdb.release_item(film(language='ml', rows=((3, '2026-12-25'), (4, '2027-01-20')), providers=('Netflix',)), NOW)
        self.assertEqual((item['filmLanguage'], item['eventDateKey'], item['releaseFormats'], item['platforms']),
                         ('ml', '2026-12-25', ['cinema', 'streaming'], ['Netflix']))
        self.assertEqual(datetime.fromtimestamp(item['eventStartAt'] / 1000, tz=None).timestamp(),
                         datetime.fromisoformat('2026-12-25T00:00:00+05:30').timestamp())
        self.assertIn('Malayalam film. In cinemas from 2026-12-25 in India.', item['summary'])

    def test_recent_and_later_dates_are_kept_and_others_dropped(self):
        self.assertFalse(tmdb.release_item(film(rows=((3, '2026-12-12'),)), NOW)['plannerEligible'])
        self.assertEqual(tmdb.release_item(film(rows=((3, '2026-12-12'), (4, '2027-01-10'))), NOW)['eventDateKey'], '2027-01-10')
        for unwanted in (film(rows=((3, '2026-11-20'),)), film(rows=((3, '2027-06-01'),)), film(country='US'), film(language='fr'),
                         film(adult=True), film(rows=((1, '2026-12-25'),))):
            self.assertIsNone(tmdb.release_item(unwanted, NOW))

    def test_a_film_found_by_several_searches_appears_once(self):
        calls = []

        def get(path, **params):
            calls.append((path, params))
            return {'results': [{'id': 7}]} if path == '/discover/movie' else film(7)
        items, health = tmdb.fetch_tmdb_releases(NOW, get=get)
        self.assertEqual([item['id'] for item in items], ['tmdb-7'])
        self.assertEqual((health['ok'], health['items']), (True, 1))
        searches = [params for path, params in calls if path == '/discover/movie']
        self.assertEqual({row['with_original_language'] for row in searches}, set(tmdb.LANGUAGES))
        self.assertTrue(all(row['region'] == 'IN' for row in searches))
        self.assertEqual(len(calls), len(tmdb.LANGUAGES) + 1)

    def test_no_key_is_skipped_and_a_refused_key_is_never_printed(self):
        with patch.dict(os.environ, clear=True):
            self.assertEqual(tmdb.fetch_tmdb_releases(NOW), ([], None))
        output = io.StringIO()
        with patch.dict(os.environ, {'TMDB_API_KEY': 'secret-key'}), redirect_stdout(output), \
                patch.object(tmdb.requests, 'get', side_effect=[type('R', (), {'ok': False, 'status_code': 401})()] * 8):
            items, health = tmdb.fetch_tmdb_releases(NOW)
        self.assertEqual((items, health['ok']), ([], False))
        self.assertIn('401', health['error'])
        self.assertNotIn('secret-key', output.getvalue() + str(health))
