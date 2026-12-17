from copy import deepcopy
import json
from pathlib import Path

import pytest

from upahead_identity.alert_notices import compare_alert_observations, compare_notices
from upahead_identity.resolver import binding_alias

FIXTURE = json.loads(Path("benchmarks/upahead/alert-notices/chennai-december-2026.json").read_text())
HOSTS = {"utility": ["utility.example.org"]}


def control():
    rows = [
        {"id": "source-a", "category": "alerts", "title": "Planned power shutdown",
         "source": "First list", "url": "https://publisher-a.example.org/report"},
        {"id": "source-b", "category": "civic", "title": "Utility maintenance today",
         "source": "Second list", "url": "https://publisher-b.example.org/notice"},
    ]
    ids = [binding_alias(r) for r in rows]
    common = {"issuerNamespace": "utility", "jurisdictionId": "district-a",
              "noticeKind": "planned_power_shutdown", "scopeComplete": True,
              "affectedScopeIds": ["feeder-1", "street-2"],
              "effectiveFrom": "2026-12-17T10:00:00+05:30",
              "effectiveUntil": "2026-12-17T15:00:00+05:30", "issuerNoticeId": "notice-17",
              "issuerEvidenceUrl": "https://utility.example.org/notices/17",
              "authorityRole": "official_issuer", "adjudicatedBy": "controlled-test"}
    evidence = {a: {**common, "sourceAlias": a} for a in ids}
    return rows, ids, evidence


def test_actual_published_wrappers_are_related_not_confirmed_even_with_matching_titles():
    a, b, *_ = FIXTURE["rawPublishedObservations"]
    got = compare_notices(a, b, external_evidence=FIXTURE["externalEvidence"], issuer_hosts=FIXTURE["issuerHosts"])
    assert got["decision"] == "RELATED_NOT_CONFIRMED"


def test_actual_direct_report_comparators_corroborate_but_dont_bind_issuer():
    a, b, *_ = FIXTURE["sourceDerivedComparators"]
    got = compare_notices(a, b, external_evidence=FIXTURE["externalEvidence"], issuer_hosts=FIXTURE["issuerHosts"])
    assert got["reason"] == "MATCHING_REPORTS_WITHOUT_ISSUER_BINDING"


@pytest.mark.parametrize("index", [2, 3])
def test_actual_other_dated_and_scoped_notices_not_merged(index):
    rows = FIXTURE["sourceDerivedComparators"]
    got = compare_notices(rows[0], rows[index], external_evidence=FIXTURE["externalEvidence"], issuer_hosts=FIXTURE["issuerHosts"])
    assert got["decision"] == "KEEP_SEPARATE"


def test_authority_bound_cross_category_pair_forms_one_shadow_notice_and_preserves_input():
    rows, ids, evidence = control()
    before = deepcopy(rows)
    # Equivalent offset is compared as an instant, not as a string.
    evidence[ids[1]]["effectiveFrom"] = "2026-12-17T04:30:00Z"
    got = compare_alert_observations(rows, external_evidence=evidence, issuer_hosts=HOSTS,
                                     compare_pairs=[tuple(ids)])
    assert [r["decision"] for r in got["comparisonReceipts"]] == ["VERIFIED_NOTICE"]
    assert len(got["occurrences"]) == 1
    assert set(x["originalSourceAlias"] for x in got["originalCategoryByShadowAlias"].values()) == set(ids)
    assert set(x["originalCategory"] for x in got["originalCategoryByShadowAlias"].values()) == {"alerts","civic"}
    assert len(got["occurrences"][0]["sourceAliases"]) == 2
    assert rows == before
    reverse = compare_alert_observations(rows[::-1], external_evidence=evidence, issuer_hosts=HOSTS, compare_pairs=[tuple(ids[::-1])])
    assert reverse == got


@pytest.mark.parametrize("change,decision", [
    ({"affectedScopeIds": ["feeder-99"]}, "KEEP_SEPARATE"),
    ({"effectiveUntil": "2026-12-17T16:00:00+05:30"}, "KEEP_SEPARATE"),
    ({"issuerNamespace": "different-issuer"}, "KEEP_SEPARATE"),
    ({"issuerNoticeId": "notice-99"}, "KEEP_SEPARATE"),
    ({"issuerNoticeId": None}, "RELATED_NOT_CONFIRMED"),
    ({"scopeComplete": False}, "RELATED_NOT_CONFIRMED"),
    ({"effectiveFrom": "2026-12-17T10:00:00"}, "RELATED_NOT_CONFIRMED"),
    ({"issuerEvidenceUrl": "https://utility.example.org.evil.test/notices/17"}, "RELATED_NOT_CONFIRMED"),
    ({"issuerEvidenceUrl": "https://attacker@utility.example.org/notices/17"}, "RELATED_NOT_CONFIRMED"),
    ({"sourceAlias": "wrong-source"}, "RELATED_NOT_CONFIRMED"),
])
def test_conflicts_unknown_scope_and_provenance_fail_closed(change, decision):
    rows, ids, evidence = control()
    evidence[ids[1]].update(change)
    out = compare_alert_observations(rows, external_evidence=evidence, issuer_hosts=HOSTS, compare_pairs=[tuple(ids)])
    assert out["comparisonReceipts"][0]["decision"] == decision
    assert len(out["occurrences"]) == 2


def test_raw_issuer_claim_cannot_promote_itself_or_cancel_a_bound_notice():
    rows, ids, evidence = control()
    rows[1].update(authorityRole="official_issuer", verified=True, status="CANCELLED")
    raw = compare_alert_observations(rows, external_evidence={}, issuer_hosts=HOSTS, compare_pairs=[tuple(ids)])
    assert len(raw["occurrences"]) == 2
    out = compare_alert_observations(rows, external_evidence=evidence, issuer_hosts=HOSTS, compare_pairs=[tuple(ids)])
    assert out["occurrences"][0]["status"] == "ACTIVE"


def test_authority_cancellation_survives_old_snapshot_and_one_remaining_alias():
    rows, ids, evidence = control()
    evidence[ids[1]]["noticeStatus"] = "CANCELLED"
    cancelled = compare_alert_observations(rows, external_evidence=evidence, issuer_hosts=HOSTS, compare_pairs=[tuple(ids)])
    assert cancelled["occurrences"][0]["status"] == "CANCELLED"
    again = compare_alert_observations(rows[:1], external_evidence=evidence, issuer_hosts=HOSTS, compare_pairs=[],
                                       prior_ledger=cancelled["ledger"])
    assert (again["occurrences"][0]["canonicalOccurrenceId"], again["occurrences"][0]["status"]) == (
        cancelled["occurrences"][0]["canonicalOccurrenceId"], "CANCELLED")
