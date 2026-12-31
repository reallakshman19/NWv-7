"""Dates, release evidence and display periods, checked on the frozen 22 Dec feed."""
import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

import fetch_upahead_events as collector
from enrich_upahead_contract import DAY_MS, H_MS, lifecycle_for_item, merge_upahead_snapshot
from upahead_dates import extract_event_dates, extract_release_dates, postpones_release

FROZEN = Path(__file__).resolve().parents[1] / "benchmarks/upahead/snapshot-2026-12-22"
SNAPSHOT = json.loads((FROZEN / "up_ahead.json").read_text(encoding="utf-8"))
LABELS = json.loads((FROZEN / "labels.json").read_text(encoding="utf-8"))
POSTPONED = json.loads((FROZEN.parent / "postponed-headlines.json").read_text(encoding="utf-8"))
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


REPORTED = int(datetime.fromisoformat("2026-12-30T08:00:00+00:00").timestamp() * 1000)
# The report itself usually repeats the day that no longer holds.
OLD_DAY = "The film was slated to hit theatres on January 1, 2027."


@pytest.mark.parametrize("row", POSTPONED["postponed"], ids=lambda row: row["title"])
def test_a_postponed_film_never_keeps_its_old_date(row):
    assert postpones_release(row["title"])
    assert day(extract_release_dates(row["title"], OLD_DAY, REPORTED, "india")[0]) == row["newDate"]


@pytest.mark.parametrize("row", POSTPONED["keepsItsDate"], ids=lambda row: row["title"])
def test_another_films_delay_or_a_denied_one_changes_nothing(row):
    assert day(extract_release_dates(row["title"], "", REPORTED, "india")[0]) == row["date"]


def test_no_frozen_release_counts_as_postponed():
    assert [row["title"] for row in ROWS.values() if row["category"] == "movies" and postpones_release(row["title"])] == []


def stored_film(title, start, **extra):
    return dict(id=title, title=title, summary=OLD_DAY, url="https://example.org/a", source="Example", sourceGroup="google_news", category="movies",
                city=None, region="india", acquisitionLocation="India", publishedAt=REPORTED, observedAt=REPORTED, firstVisibleAt=REPORTED,
                eventStartAt=start, eventEndAt=None, eventDateKey=day(start), expiryAt=collector.derive_expiry(start, None, REPORTED, "movies", "india"),
                datePrecision="day", dateConfidence="inferred", dateSource="title_or_summary", plannerEligible=True, localityScore=0.5) | extra


def test_a_stored_postponed_film_loses_its_date_but_stays_for_a_week():
    first, listed = ms("2027-01-01T00:00:00+00:00"), REPORTED + H_MS
    postponed = stored_film("Asareeri release postponed", first)
    moved = stored_film("Asareeri release postponed to January 14", first)
    kept = stored_film("Mysaa to release on January 1 after Asareeri is postponed", first)
    catalogue = stored_film("Delayed", first, sourceGroup="tmdb")
    assert collector.corrected(kept) is kept and collector.corrected(catalogue) is catalogue
    rows = [collector.corrected(row) for row in (postponed, moved, kept)]
    assert [day(row["eventStartAt"]) for row in rows] == [None, "2027-01-14", "2027-01-01"]
    assert [row.get("releaseStatus") for row in rows] == ["postponed", "postponed", None]
    assert [collector.corrected(row) is row for row in rows] == [True] * 3, "a second run changes nothing"
    snapshot = lambda at: merge_upahead_snapshot(dict(items=rows, pendingItems=[]), [], at, fetched=True)
    assert {row["title"] for row in snapshot(listed)["items"] + snapshot(listed)["pendingItems"]} == {row["title"] for row in rows}
    # Neither the old day nor two weeks after it decides when the story ends.
    after = snapshot(REPORTED + 7 * DAY_MS + H_MS)
    assert postponed["title"] not in {row["title"] for row in after["items"] + after["pendingItems"]}
