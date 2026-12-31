"""A publisher's name can hold a place. It says who wrote a story, not where it happens."""
import json
import time
from calendar import timegm
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

import fetch_upahead_events as collector
import upahead_place_files as files
from upahead_local_policy import classify_retail_offer

NOW = int(time.time() * 1000) // 1000 * 1000
SOON = datetime.now(timezone.utc) + timedelta(days=5)
DAY = f'{SOON:%B} {SOON.day}, {SOON.year}'


def found(monkeypatch, category, searched, headline, publisher):
    """The items that a Google News search yields for one story."""
    entry = dict(title=f'{headline} - {publisher}', summary=f'<a href="x">{headline}</a>&nbsp;&nbsp;<font>{publisher}</font>',
                 link='https://news.google.com/rss/articles/' + str(abs(hash(headline + publisher))),
                 source=dict(title=publisher, href='https://example.org'),
                 published_parsed=time.gmtime(NOW / 1000 - 3600))
    monkeypatch.setattr(collector, '_safe_feed_parse', lambda url: SimpleNamespace(entries=[entry]))
    items, _ = collector.fetch_category_items(category, searched, [('https://news.google.com/rss/search?q=x', 'Search', 'google_news')], NOW)
    return items


def place(monkeypatch, *story):
    (item,) = found(monkeypatch, *story)
    return item['city'], item['region'], files.in_main_file(item)


@pytest.mark.parametrize('publisher', ['Kerala TV', 'Telangana Today', 'Pune Mirror', 'Deccan Herald Bengaluru', 'The Times of India'])
def test_a_national_release_reaches_the_home_cities_whoever_reports_it(monkeypatch, publisher):
    assert place(monkeypatch, 'movies', 'India', f'Red Flower OTT Release Date Confirmed: Streams from {DAY}', publisher) == (None, 'india', True)


def test_a_story_about_kerala_stays_out_of_the_home_cities(monkeypatch):
    for publisher in ('Kerala TV', 'The Hindu'):
        assert place(monkeypatch, 'events', 'Chennai', f'Craft fair across Kerala from {DAY}', publisher) == (None, 'kerala', False)
        assert place(monkeypatch, 'events', 'Chennai', f'Food festival in Kochi on {DAY}', publisher) == ('Kochi', 'kerala', False)


def test_other_tabs_ignore_the_publisher_too(monkeypatch):
    # An event found for Chennai, reported by a paper of another city.
    assert place(monkeypatch, 'events', 'Chennai', f'Book fair opens on {DAY}', 'Deccan Herald Bengaluru') == (None, 'tn', True)
    # A nationwide fare sale.
    assert place(monkeypatch, 'airlines', 'global', f'Air India fare sale starts {DAY}', 'Kerala TV') == (None, None, True)
    # A chain that sells all over India.
    assert place(monkeypatch, 'shopping', 'online-india', f'Croma sale: 40% off until {DAY}', 'Pune Mirror') == (None, 'india', True)


def test_a_paper_of_the_searched_city_still_places_its_story(monkeypatch):
    assert place(monkeypatch, 'events', 'Hyderabad', f'Numaish exhibition opens on {DAY}', 'Hyderabad Mail') == ('Hyderabad', 'telangana', False)
    # The place that the headline names comes first.
    assert place(monkeypatch, 'events', 'Hyderabad', f'Craft exhibition in Delhi on {DAY}', 'Hyderabad Mail')[0] == 'Delhi'


def test_only_the_closing_publisher_name_is_removed():
    assert collector.without_publisher('Water cut in Pune  Pune', 'Pune') == 'Water cut in Pune'
    assert collector.without_publisher('Kerala TV awards night  The Hindu', 'The Hindu') == 'Kerala TV awards night'
    assert collector.without_publisher('A fair', '') == 'A fair'


def test_the_offer_city_comes_from_the_text_without_its_publisher():
    assert classify_retail_offer('Croma sale 40% off Pune Mirror', '', 'online-india', 'Croma sale 40% off')['city'] is None
    assert classify_retail_offer('Croma sale in Pune Kerala TV', '', 'online-india', 'Croma sale in Pune')['city'] == 'Pune'


def stored(id, title, source, city, region, category='movies', searched='India', **extra):
    start = timegm(SOON.date().timetuple()) * 1000
    return dict(id=id, title=title, summary=f'{title}    {source}', url=f'https://example.org/{id}', source=source, sourceGroup='google_news',
                category=category, city=city, region=region, acquisitionLocation=searched, publishedAt=NOW - 3_600_000, observedAt=NOW - 1_800_000,
                eventStartAt=start, eventEndAt=None, expiryAt=start + 86_400_000, datePrecision='day', dateConfidence='exact',
                eventDateKey=SOON.date().isoformat(), dateSource='title_or_summary', localityScore=0.5) | extra


def test_a_run_moves_stories_that_were_stored_under_the_publishers_place(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    (tmp_path / files.FOLDER).mkdir(parents=True)
    lost = stored('lost', f'Mayan OTT Release Date Confirmed: Streams from {DAY}', 'Kerala TV', None, 'kerala')
    astray = stored('astray', f'Book fair opens on {DAY}', 'Deccan Herald Bengaluru', 'Bangalore', 'karnataka', 'events', 'Chennai')
    local = stored('local', f'Craft fair across Kerala from {DAY}', 'Kerala TV', None, 'kerala', 'events', 'Chennai')
    for name, rows in (('india', [lost, local]), ('bangalore', [astray])):
        (tmp_path / files.FOLDER / f'{name}.json').write_text(json.dumps(dict(schemaVersion=1, place=name, fetchedAt=NOW, items=rows, pendingItems=[])))
    # Nothing new is found: the stored stories alone must be put right.
    monkeypatch.setattr(collector, 'jobs_for_run', lambda previous: [])
    monkeypatch.setattr(collector, 'LOCAL_SOURCES', {})
    monkeypatch.setattr(collector, 'fetch_tmdb_releases', lambda ts: ([], None))
    monkeypatch.setattr(collector, 'collect_disaster_alerts', lambda ts: ([], {}))
    monkeypatch.setattr(collector, 'add_release_pictures', lambda pools, read: {})
    regions = lambda path: {row['id']: row['region'] for row in (lambda value: value['items'] + value['pendingItems'])(json.loads((tmp_path / path).read_text()))}
    for _ in range(2):  # A second run changes nothing.
        collector.main()
        assert regions(collector.UP_AHEAD_PATH) == {'lost': 'india', 'astray': 'tn'}
        assert regions(f'{files.FOLDER}/india.json') == {'lost': 'india', 'local': 'kerala', 'astray': 'tn'}
        assert regions(f'{files.FOLDER}/bangalore.json') == {}
        assert files.validate_place_files(collector.now_ms()) == []
