"""Dates, release evidence and display periods, checked on the frozen 22 Dec feed."""
import json
from datetime import datetime, timezone
from pathlib import Path

import fetch_upahead_events as collector
from enrich_upahead_contract import DAY_MS, H_MS, lifecycle_for_item
from upahead_dates import extract_event_dates, extract_release_dates

FROZEN = Path(__file__).resolve().parents[1] / "benchmarks/upahead/snapshot-2026-12-22"
SNAPSHOT = json.loads((FROZEN / "up_ahead.json").read_text(encoding="utf-8"))
LABELS = json.loads((FROZEN / "labels.json").read_text(encoding="utf-8"))
ROWS = {row["id"]: row for row in [*SNAPSHOT["items"], *SNAPSHOT["pendingItems"]]}


def ms(value):
    return int(datetime.fromisoformat(value).timestamp() * 1000)


def day(value):
    return datetime.fromtimestamp(value / 1000, timezone.utc).date().isoformat() if value else None


def released(row):
    return extract_release_dates(row["title"], row["summary"], row["publishedAt"], row["region"])[0]


def test_dotted_headline_dates_are_read():
    for label in LABELS["headlineDates"]:
        row = ROWS[label["id"]]
        assert day(extract_event_dates(row["title"], row["publishedAt"], "Chennai")[0]) == label["eventDateKey"]


def test_times_and_versions_are_not_dates():
    for text in ("Doors open 10.30 pm", "Xmas Eve 2.0 at Mannat", "App update 2.0.1"):
        assert extract_event_dates(text, SNAPSHOT["generatedAt"], "Chennai")[0] is None


def test_film_news_is_not_a_release_and_releases_keep_their_date():
    assert [ROWS[i]["title"] for i in LABELS["filmNewsNotRelease"]["ids"] if released(ROWS[i])] == []
    assert [ROWS[i]["title"] for i in LABELS["filmRelease"]["ids"] if released(ROWS[i]) != ROWS[i]["eventStartAt"]] == []


def test_a_trailer_date_is_not_the_film_date():
    now = SNAPSHOT["generatedAt"]
    assert extract_release_dates("Toxic trailer to release on December 25", "", now)[0] is None
    assert day(extract_release_dates("Toxic trailer to release on December 25, film releases on January 9", "", now)[0]) == "2027-01-09"


def test_records_from_an_earlier_run_follow_the_current_rules():
    kept = [row for row in ROWS.values() if collector.still_admitted(row)]
    assert not [row for row in kept if row["category"] == "festivals"]
    assert not {row["id"] for row in kept} & set(LABELS["filmNewsNotRelease"]["ids"])
    assert set(LABELS["filmRelease"]["ids"]) <= {row["id"] for row in kept}


def test_opened_film_stays_listed_for_fourteen_days():
    start = ms("2026-12-24T00:00:00+00:00")
    film = dict(category="movies", region="india", eventStartAt=start, eventDateKey="2026-12-24", datePrecision="day",
                publishedAt=start - DAY_MS, observedAt=start - DAY_MS, firstVisibleAt=start - DAY_MS,
                expiryAt=collector.derive_expiry(start, None, start, "movies", "india"))
    assert lifecycle_for_item(film, start + 13 * DAY_MS)["isVisible"]
    assert not lifecycle_for_item(film, start + 15 * DAY_MS)["isVisible"]


def test_national_items_use_their_own_country_clock():
    start = ms("2026-12-24T00:00:00+00:00")
    assert collector.derive_expiry(start, None, start, "events", "india") == ms("2026-12-25T00:00:00+05:30")
    assert collector.derive_expiry(start, None, start, "events", "oman") == ms("2026-12-25T00:00:00+04:00")


def test_undated_weather_alert_lasts_one_day():
    now = SNAPSHOT["generatedAt"]
    alert = dict(category="weather_alerts", city="Chennai", publishedAt=now, observedAt=now)
    assert lifecycle_for_item(alert, now)["displayUntil"] == now + 24 * H_MS
