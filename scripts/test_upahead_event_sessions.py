from copy import deepcopy
from pathlib import Path
import json

import pytest

from upahead_identity.event_sessions import resolve_event_sessions

FIXTURE = json.loads((Path(__file__).resolve().parents[1] /
                     "benchmarks/upahead/event-sessions/chennai-dec17.json").read_text(encoding="utf-8"))
CURATED = FIXTURE["curatedSessions"]
ROWS = FIXTURE["observations"]


def by_sessions(output):
    return {card["title"]: card for card in output["cards"]
            if card["decision"] == "VERIFIED_BINDING"}


def test_published_records_group_only_the_two_verified_sessions():
    replay = resolve_event_sessions(ROWS, curated_sessions=CURATED)
    assert replay["mode"] == "SHADOW_ONLY"
    assert len(replay["cards"]) == 6
    events = by_sessions(replay)
    assert not replay["review"]
    hacker = events["HackerX Chennai (AI)"]
    assert len(hacker["sourceIds"]) == 4 and len(hacker["sources"]) == 4
    assert hacker["startAt"] == 1797510600000 and hacker["endAt"] == 1797521400000
    assert {(opt["role"], opt["kind"]) for opt in hacker["registrationOptions"]} == {
        ("employer", "ticket"), ("candidate", "waitlist")}
    assert {src["observedScope"]["eventStartAt"] for src in hacker["sources"]} == {1797530400000}
    vinyl = next(v for k, v in events.items() if k != hacker["title"])
    assert len(vinyl["sourceIds"]) == len(vinyl["registrationOptions"]) == 3
    assert vinyl["endAt"] is None and vinyl["startAt"] == 1797606000000
    assert {r["sourceIds"][0] for r in replay["cards"] if r["decision"] != "VERIFIED_BINDING"} == set(FIXTURE["controlIds"])


def test_order_does_not_change_output_and_inputs_stay_unchanged():
    snapshot = deepcopy(ROWS)
    result = resolve_event_sessions(ROWS, curated_sessions=CURATED)
    assert result == resolve_event_sessions(list(reversed(ROWS)), curated_sessions=list(reversed(CURATED)))
    assert ROWS == snapshot


@pytest.mark.parametrize("update", [
    {"city": "Muscat"}, {"venue": "Another room"}, {"eventStartAt": 1797609600000},
    {"eventEndAt": 1797630000000}, {"title": "Same venue, different live gig"},
    {"sessionId": "late-show"},
])
def test_modified_source_does_not_inherit_an_old_binding(update):
    rows = deepcopy(ROWS)
    target = next(r for r in rows if r["id"] == "a5c025cb9eb5acb94142642d")
    target.update(update)
    result = resolve_event_sessions(rows, curated_sessions=CURATED)
    assert len(result["cards"]) == 7
    assert any(r["sourceIds"] == [target["id"]] and r["decision"] != "VERIFIED_BINDING"
               for r in result["cards"])
    if "sessionId" not in update:
        assert any(r["reason"] == "OBSERVED_SCOPE_CHANGED" for r in result["review"])


def test_clock_correction_requires_evidence_not_a_shared_ticket_label():
    bindings = deepcopy(CURATED)
    bindings[1].pop("startTimeEvidence")
    result = resolve_event_sessions(ROWS, curated_sessions=bindings)
    assert len(result["cards"]) == 9
    assert [row["reason"] for row in result["review"]] == ["START_CONFLICT"] * 4


def test_raw_occurrence_claims_never_create_a_binding():
    rows = [{**r, "occurrenceId": "fake-id", "authorityRole": "organizer"} for r in ROWS]
    result = resolve_event_sessions(rows, curated_sessions=[])
    assert len(result["cards"]) == len(ROWS) and not by_sessions(result)


def test_competing_registry_claim_keeps_the_observation_separate():
    groups = deepcopy(CURATED)
    groups[1]["members"].append(groups[0]["members"][0])
    result = resolve_event_sessions(ROWS, curated_sessions=groups)
    assert len(result["cards"]) == 7
    assert any(r["reason"] == "CONFLICTING_SESSION_BINDINGS" for r in result["review"])


def test_untrusted_action_url_is_refused():
    groups = deepcopy(CURATED)
    groups[0]["registrationOptions"][0]["url"] = "javascript:void(0)"
    with pytest.raises(ValueError, match="registration option"):
        resolve_event_sessions(ROWS, curated_sessions=groups)


def test_raw_member_cancellation_cannot_cancel_an_authority_session():
    rows = deepcopy(ROWS)
    next(r for r in rows if r["id"] == "43b8db11f6e0cedd09c3b05d")["status"] = "CANCELLED"
    out = resolve_event_sessions(rows, curated_sessions=CURATED)
    official = by_sessions(out)["HackerX Chennai (AI)"]
    unverified = next(c for c in out["cards"] if c["sourceIds"] == ["43b8db11f6e0cedd09c3b05d"])
    assert len(official["sourceIds"]) == 3 and official["status"] == "ACTIVE"
    assert unverified["status"] == "CANCELLED" and not unverified["registrationOptions"]
    assert any(r["reason"] == "UNVERIFIED_CANCELLATION" for r in out["review"])
