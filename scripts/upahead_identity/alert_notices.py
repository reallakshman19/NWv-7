"""Shadow-only alert notice comparison; never reads authority from the RSS row.

News reports can corroborate a proposed match, but only issuer evidence that
also binds the individual source observation may authorize identity.
"""
from __future__ import annotations

from datetime import datetime
import hashlib
from itertools import combinations
import json
import re
import unicodedata
from urllib.parse import urlsplit

from .resolver import binding_alias, resolve_observations

NOTICE_CATEGORIES = frozenset({"alerts", "civic", "weather_alerts"})
KINDS = frozenset({"planned_power_shutdown", "road_closure", "water_interruption", "weather_warning"})
_ID = re.compile(r"[a-z0-9][a-z0-9:_-]{0,127}\Z")


def _words(value):
    return " ".join(unicodedata.normalize("NFKC", str(value or "")).casefold().split())


def _secure_url(value):
    if not isinstance(value, str):
        return False
    try:
        u = urlsplit(value)
        return u.scheme == "https" and bool(u.hostname) and not (u.username or u.password)
    except ValueError:
        return False


def _instant(value):
    if not isinstance(value, str) or not re.fullmatch(
        r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})", value
    ):
        return None
    try:
        return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() * 1000)
    except (ValueError, OverflowError):
        return None


def _scope(witness):
    if not isinstance(witness, dict) or witness.get("scopeComplete") is not True:
        return None
    issuer, jurisdiction, kind = (witness.get(k) for k in ("issuerNamespace", "jurisdictionId", "noticeKind"))
    if not isinstance(issuer, str) or not _ID.fullmatch(issuer) or not isinstance(jurisdiction, str) or not _ID.fullmatch(jurisdiction) or not isinstance(kind, str) or kind not in KINDS:
        return None
    area = witness.get("affectedScopeIds")
    if not isinstance(area, list) or not area or len(area) > 250 or any(not isinstance(x, str) or not _ID.fullmatch(x) for x in area):
        return None
    start, end = _instant(witness.get("effectiveFrom")), _instant(witness.get("effectiveUntil"))
    if not start or not end or end <= start:
        return None
    return (issuer, jurisdiction, kind, start, end, tuple(sorted(set(area))))


def _issuer_bound(row, witness, issuer_hosts):
    """Require explicitly attested observation linkage plus an allowed issuer URL."""
    if not witness or witness.get("authorityRole") != "official_issuer" or not witness.get("adjudicatedBy"):
        return False
    if witness.get("sourceAlias") != binding_alias(row):
        return False
    url = witness.get("issuerEvidenceUrl")
    if not _secure_url(url):
        return False
    allowed = issuer_hosts.get(witness.get("issuerNamespace"), ())
    return isinstance(allowed, (tuple, list, set, frozenset)) and urlsplit(url).hostname in allowed


def _external_state(witness):
    state = (witness or {}).get("noticeStatus", "ACTIVE")
    return state if state in {"ACTIVE", "CANCELLED"} else None


def compare_notices(left, right, *, external_evidence, issuer_hosts):
    """Receipts separate missing evidence, conflict, corroboration and authority."""
    a, b = binding_alias(left), binding_alias(right)
    x, y = external_evidence.get(a), external_evidence.get(b)
    sx, sy = _scope(x), _scope(y)
    receipt = {"sourceAliases": sorted([a, b])}
    if left.get("category") not in NOTICE_CATEGORIES or right.get("category") not in NOTICE_CATEGORIES:
        return {**receipt, "decision": "KEEP_SEPARATE", "reason": "NOT_BOTH_NOTICE_OBSERVATIONS"}
    if sx is None or sy is None:
        return {**receipt, "decision": "RELATED_NOT_CONFIRMED", "reason": "INCOMPLETE_INDEPENDENT_NOTICE_SCOPE"}
    ids = [z.get("issuerNoticeId") for z in (x, y) if z.get("issuerNoticeId") is not None]
    if any(not isinstance(i, str) or not _ID.fullmatch(i) for i in ids):
        return {**receipt, "decision": "RELATED_NOT_CONFIRMED", "reason": "UNUSABLE_ISSUER_NOTICE_ID"}
    if sx != sy:
        return {**receipt, "decision": "KEEP_SEPARATE", "reason": "DIFFERENT_ISSUER_SCOPE_OR_WINDOW"}
    if len(set(ids)) > 1:
        return {**receipt, "decision": "KEEP_SEPARATE", "reason": "DIFFERENT_ISSUER_NOTICE_ID"}
    # A scoped notice with an ID must not bridge to a notice lacking that ID.
    if len(ids) == 1:
        return {**receipt, "decision": "RELATED_NOT_CONFIRMED", "reason": "ASYMMETRIC_NOTICE_ID"}
    if any(_external_state(z) is None for z in (x, y)):
        return {**receipt, "decision": "RELATED_NOT_CONFIRMED", "reason": "UNKNOWN_NOTICE_STATUS"}
    if not (_issuer_bound(left, x, issuer_hosts) and _issuer_bound(right, y, issuer_hosts)):
        return {**receipt, "decision": "RELATED_NOT_CONFIRMED", "reason": "MATCHING_REPORTS_WITHOUT_ISSUER_BINDING"}
    return {**receipt, "decision": "VERIFIED_NOTICE", "reason": "ISSUER_BOUND_IDENTICAL_SCOPE",
            "evidenceRefs": sorted({x["issuerEvidenceUrl"], y["issuerEvidenceUrl"]})}


def _scoped_key(witness):
    scope = _scope(witness)
    identity = [*scope[:3], witness.get("issuerNoticeId")]
    # Distinct bounded time windows/areas cannot collapse even with a reused ID.
    return hashlib.sha256(json.dumps([identity, scope], separators=(",", ":")).encode()).hexdigest()


def compare_alert_observations(rows, *, external_evidence, issuer_hosts, compare_pairs, prior_ledger=None):
    """Use the existing V2 registry only on fully bound shadow notice groups."""
    if len(rows) > 200 or len(compare_pairs) > 20_000:
        raise ValueError("Alert comparison exceeds shadow workload limit")
    aliases = {binding_alias(row): row for row in rows}
    if len(aliases) != len(rows):
        raise ValueError("Alert comparison expects one frozen observation per source alias")
    pairs = {tuple(sorted((a, b))) for a, b in compare_pairs if a != b}
    if not all(a in aliases and b in aliases for a, b in pairs):
        raise ValueError("Comparison reference does not resolve to a frozen source observation")
    # Check all compatible attested scopes, not merely an operator-selected edge.
    qualified, eligible = {}, set()
    for key, row in aliases.items():
        w = external_evidence.get(key)
        notice_id = (w or {}).get("issuerNoticeId") if isinstance(w, dict) else None
        if (row.get("category") in NOTICE_CATEGORIES and _scope(w) and _issuer_bound(row, w, issuer_hosts)
            and _external_state(w) is not None and (notice_id is None or (isinstance(notice_id, str) and _ID.fullmatch(notice_id)))):
            qualified.setdefault(_scope(w), []).append(key)
            eligible.add(key)
    for keys in qualified.values():
        pairs.update(tuple(sorted(p)) for p in combinations(keys, 2))
    receipts = [compare_notices(aliases[a], aliases[b], external_evidence=external_evidence,
                                issuer_hosts=issuer_hosts) for a, b in sorted(pairs)]
    # Original rows remain byte-for-byte outside the shadow path. Category
    # projection here only lets one vetted notice be shared across reader tabs.
    normalized, bindings, category_receipts = [], {}, {}
    for key, row in sorted(aliases.items()):
        if key not in eligible:
            # Unbound source state never propagates to an issuer-bound key.
            normalized.append(dict(row))
            continue
        w = external_evidence[key]
        scope = _scope(w)
        copy = {**row, "category": "alerts", "status": _external_state(w),
                "sourceRecordId": key, "eventStartAt": scope[3], "eventEndAt": scope[4], "expiryAt": scope[4]}
        alias = binding_alias(copy)
        bindings[alias] = {"authorityRole": "official_issuer", "authorityNamespace": scope[0],
                           "authorityOccurrenceId": _scoped_key(w), "evidenceRefs": [w["issuerEvidenceUrl"]],
                           "adjudicatedBy": w["adjudicatedBy"]}
        category_receipts[alias] = {"originalSourceAlias": key, "originalCategory": row["category"]}
        normalized.append(copy)
    resolved = resolve_observations(normalized, trusted_bindings=bindings, prior_ledger=prior_ledger)
    return {"mode": "SHADOW_ONLY", "comparisonReceipts": receipts,
            "originalCategoryByShadowAlias": category_receipts, **resolved}
