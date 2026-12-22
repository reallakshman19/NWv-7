"""The collectors read the same place list and names as the site."""
import subprocess
from pathlib import Path

import fetch_upahead_events as collector
from upahead_local_policy import explicit_city
from upahead_places import CITIES, find_place, offset_minutes, places_named_in

ROOT = Path(__file__).resolve().parents[1]


def test_generated_list_matches_the_weather_cities():
    subprocess.run(['node', 'scripts/generate_upahead_places.mjs', '--check'], cwd=ROOT, check=True)
    assert len(CITIES) == 51


def test_names_resolve_to_one_city():
    assert find_place('Bengaluru')['name'] == find_place('blr')['name'] == 'Bangalore'
    assert [row['name'] for row in places_named_in('Navi Mumbai and Madras')] == ['Navi Mumbai', 'Chennai']
    assert (offset_minutes('kerala'), offset_minutes('Seeb'), offset_minutes('London')) == (330, 240, None)


def test_item_place_comes_from_its_text_not_the_search():
    place = lambda text, searched='Chennai': {key: collector.item_locality(text, searched)[key] for key in ('city', 'region')}
    assert place('Jazz night in Mumbai') == {'city': 'Mumbai', 'region': 'maharashtra'}
    assert place('Delhi band plays Chennai') == {'city': 'Chennai', 'region': 'tn'}
    assert place('Craft fair across Kerala') == {'city': None, 'region': 'kerala'}
    assert place('Expo in Dubai') == {'city': 'Dubai', 'region': None}
    assert place('Craft fair dates announced') == {'city': None, 'region': 'tn'}


def test_an_alert_needs_the_searched_city_in_its_text():
    assert explicit_city('Power cut in Pune', 'Pune') == 'Pune'
    assert explicit_city('Power cut in Pune', 'Chennai') is None
