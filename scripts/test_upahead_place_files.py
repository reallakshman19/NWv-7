"""Per-city files, gentle requests and the rotation of state searches."""
import json
import time
from types import SimpleNamespace

import pytest

import fetch_upahead_events as collector
from upahead_place_files import FILES, file_ids_for, in_main_file, publish_place_files, validate_place_files

DAY, HOUR = 86_400_000, 3_600_000
NOW = int(time.time() * 1000) // 1000 * 1000


def event(id, city=None, region=None, days=3, **extra):
    start = NOW + days * DAY
    return dict(id=id, title=f'Craft fair {id}', url=f'https://example.org/{id}', category='events', city=city, region=region,
                publishedAt=NOW - HOUR, eventStartAt=start, eventEndAt=start + 2 * HOUR, expiryAt=start + 2 * HOUR,
                datePrecision='time', dateConfidence='explicit', plannerEligible=True, displayEligible=True) | extra


def publish(folder, items, ts=NOW, **extra):
    return publish_place_files(items, ts, acquisition={}, statuses={}, admitted=lambda item: True, folder=folder, **extra)


def ids(folder, name):
    value = json.loads((folder / f'{name}.json').read_text())
    return sorted(item['id'] for item in value['items'] + value['pendingItems'])


def test_items_go_to_their_city_state_or_country():
    assert file_ids_for(event('a', 'Mumbai')) == ['mumbai']
    assert file_ids_for(event('a', 'Navi Mumbai')) == ['navi-mumbai']
    assert file_ids_for(event('a', None, 'kerala')) == ['india']
    assert file_ids_for(event('a', 'Kerala', 'tn')) == ['india']
    assert file_ids_for(event('a', None, 'oman')) == ['oman']
    assert file_ids_for(event('a')) == ['india', 'oman']
    assert file_ids_for(event('a', 'Dubai')) == []
    assert [in_main_file(event('a', *place)) for place in (('Chennai',), ('Mumbai',), (None, 'tn'), (None, 'kerala'), (None, 'india'), ('Muscat',))] \
        == [True, False, True, False, True, True]


def test_files_are_published_kept_and_validated(tmp_path):
    manifest = publish(tmp_path, [event('m1', 'Mumbai'), event('later', 'Mumbai', days=40), event('n1', None, 'india')])
    assert len(FILES) == len(manifest['places']) == 53
    assert validate_place_files(NOW, tmp_path) == []
    publish(tmp_path, [event('m2', 'Mumbai')], NOW + HOUR)
    assert ids(tmp_path, 'mumbai') == ['later', 'm1', 'm2']
    assert ids(tmp_path, 'india') == ['n1']
    publish(tmp_path, [], NOW + 5 * DAY)
    assert ids(tmp_path, 'mumbai') == ['later']


def test_an_unchanged_file_is_not_rewritten_for_a_day(tmp_path):
    publish(tmp_path, [event('m1', 'Mumbai')])
    before = (tmp_path / 'mumbai.json').read_bytes()
    publish(tmp_path, [event('m1', 'Mumbai')], NOW + 3 * HOUR)
    assert (tmp_path / 'mumbai.json').read_bytes() == before
    assert validate_place_files(NOW + 3 * HOUR, tmp_path) == []
    publish(tmp_path, [event('m1', 'Mumbai')], NOW + 25 * HOUR)
    assert (tmp_path / 'mumbai.json').read_bytes() != before


def test_the_first_file_starts_from_the_combined_feed(tmp_path):
    publish(tmp_path, [], seed=dict(items=[event('old', 'Chennai')], pendingItems=[]))
    assert ids(tmp_path, 'chennai') == ['old']


def test_validation_reports_a_misplaced_item_and_a_missing_file(tmp_path):
    publish(tmp_path, [event('m1', 'Mumbai')])
    value = json.loads((tmp_path / 'mumbai.json').read_text())
    value['items'][0]['city'] = 'Chennai'
    (tmp_path / 'mumbai.json').write_text(json.dumps(value))
    (tmp_path / 'pune.json').unlink()
    assert validate_place_files(NOW, tmp_path) == ['mumbai: contains an item for another place', 'pune: file is missing or belongs to another place']
    assert 'Place manifest is stale or future-dated' in validate_place_files(NOW + 13 * HOUR, tmp_path)


def test_every_state_is_searched_once_in_three_runs():
    turns = [{job[1] for job in collector.state_jobs(NOW + turn * 3 * HOUR)} for turn in range(3)]
    assert set.union(*turns) == set(collector.STATE_GROUPS) and sum(map(len, turns)) == len(collector.STATE_GROUPS)
    searched = {city for cities in collector.STATE_GROUPS.values() for city in cities}
    assert searched | set(collector.FULL_CITIES) == set(collector.CITIES)


def test_a_run_sends_a_bounded_number_of_google_searches():
    for turn in range(3):
        jobs = [feeds for places in collector.CATEGORY_FEEDS.values() for feeds in places.values()]
        jobs += [job[2] for job in collector.state_jobs(NOW + turn * 3 * HOUR)]
        assert len({feed[0] for feeds in jobs for feed in feeds if 'news.google.com' in feed[0]}) <= 50


def test_a_state_search_counts_for_each_of_its_cities_and_is_remembered():
    row = dict(category='events', city='Rajasthan', ok=True, items=2)
    summary = collector.acquisition_summary({'a': row}, NOW)
    assert set(summary['byCategory']['events']['byLocation']) == {'Jaipur', 'Jodhpur', 'Kota'}
    later = collector.acquisition_summary({'b': dict(row, city='Mumbai')}, NOW + 3 * HOUR)
    kept = collector.carry_city_checks(later, dict(acquisitionSummary=summary), NOW + 3 * HOUR)['byCategory']['events']['byLocation']
    assert kept['Jaipur']['checkedAt'] == NOW and 'Mumbai' in kept


@pytest.fixture
def web(monkeypatch):
    monkeypatch.setattr(collector, 'HOST_PAUSE_SECONDS', 0)
    monkeypatch.setattr(collector, '_feeds', {})
    monkeypatch.setattr(collector, '_hosts', {})
    calls = []

    def serve(status):
        def get(url, **_):
            calls.append(url)
            def check():
                if status != 200:
                    raise collector.requests.HTTPError(str(status))
            return SimpleNamespace(status_code=status, raise_for_status=check, content=b'<rss version="2.0"><channel><item><title>x</title></item></channel></rss>')
        monkeypatch.setattr(collector.requests, 'get', get)
        return calls
    return serve


def test_one_address_is_requested_once(web):
    calls = web(200)
    assert collector._safe_feed_parse('https://a.example/rss') is collector._safe_feed_parse('https://a.example/rss')
    assert len(calls) == 1


def test_a_source_that_refuses_is_left_alone(web):
    calls = web(429)
    for path in ('one', 'one', 'two'):
        with pytest.raises((collector.requests.HTTPError, RuntimeError)):
            collector._safe_feed_parse(f'https://a.example/{path}')
    assert len(calls) == 1
