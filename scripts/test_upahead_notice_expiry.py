"""Producer regressions based on archived UpAhead output, plus negative controls."""
import json
from datetime import datetime
from pathlib import Path

import pytest

from enrich_upahead_contract import enrich_items, lifecycle_for_item, merge_upahead_snapshot, scheduled_notice_day_cutoff


FIXTURE = json.loads((Path(__file__).resolve().parents[1]
                      / "benchmarks/upahead/notice-expiry/published-dec17.json").read_text())
ROWS = FIXTURE["rows"]
NOW = FIXTURE["asOf"]
STALE, CURRENT = ROWS[0], ROWS[2]


def clock(value):
    return int(datetime.fromisoformat(value).timestamp() * 1000)


def test_archived_snapshot_removes_only_the_two_stale_shutdown_rows():
    assert [row["id"] for row in enrich_items(ROWS, NOW)] == FIXTURE["expectedActiveAtSnapshot"]
    assert lifecycle_for_item(STALE, NOW)["retentionReason"] == "scheduled_notice_day_end"
    assert lifecycle_for_item(ROWS[4], NOW)["displayUntil"] == ROWS[4]["expiryAt"]


def test_rolling_merge_cannot_revive_a_republished_past_notice():
    later = {**STALE, "id": "another-rss-copy", "publishedAt": NOW + 60_000, "expiryAt": NOW + 36 * 3_600_000}
    result = merge_upahead_snapshot({"items": ROWS}, [later], NOW + 60_000, fetched=True)
    assert {row["id"] for row in result["items"]} == set(FIXTURE["expectedActiveAtSnapshot"])


def test_date_only_cutoff_is_exclusive_local_midnight_not_an_invented_hour():
    cutoff = clock("2026-12-18T00:00:00+05:30")
    assert scheduled_notice_day_cutoff(CURRENT) == cutoff
    row = {**CURRENT, "expiryAt": cutoff + 3_600_000}
    assert lifecycle_for_item(row, cutoff - 1)["isVisible"] is True
    assert lifecycle_for_item(row, cutoff)["isVisible"] is False


def test_structured_end_and_shorter_expiry_remain_unchanged():
    earlier = clock("2026-12-17T15:00:00+05:30")
    assert lifecycle_for_item({**CURRENT, "expiryAt": earlier}, NOW)["displayUntil"] == earlier
    structured = {**CURRENT, "eventStartAt": NOW, "eventEndAt": earlier}
    assert lifecycle_for_item(structured, NOW)["displayUntil"] == earlier
    assert scheduled_notice_day_cutoff(structured) is None


@pytest.mark.parametrize("overrides", [
    {"title": "Power Shutdown Areas in Chennai - Thursday (31.11.2026)"},
    {"title": "Power Shutdown Areas in Chennai - Monday (03.12.2026)"},
    {"title": "Power Shutdown Areas in Chennai - Thursday (03.12)"},
    {"title": "Power Shutdown Areas in Chennai - Thursday (03.12.2026) to (17.12.2026)"},
    {"title": "Power Shutdown Areas in Chennai - Thursday (03.12.2026) rescheduled"},
    {"sourceUrl": "https://www.livechennai.com.example.org"},
    {"source": "Another Publisher"},
    {"city": "Muscat"},
    {"category": "weather_alerts"},
    {"category": "shopping"},
])
def test_does_not_infer_date_for_unsupported_ambiguous_or_structured_sources(overrides):
    row = {**STALE, **overrides}
    assert scheduled_notice_day_cutoff(row) is None
    assert lifecycle_for_item(row, NOW)["displayUntil"] == row["expiryAt"]
