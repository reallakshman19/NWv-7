"""Evidence-bound event-session shadow, layered on the shared UpAhead resolver.

The trusted register is adjudicated input, not produced by a raw listing.
A registration action is not an occurrence and must survive deduplication.
"""
from __future__ import annotations

import json
from collections import Counter, defaultdict
from collections.abc import Mapping, Sequence
from datetime import datetime
from urllib.parse import urlsplit

from .resolver import binding_alias, resolve_observations

ROLES = {"attendee", "employer", "candidate"}
KINDS = {"ticket", "waitlist", "listing"}


def _https(value: object) -> bool:
    if not isinstance(value, str) or any(c.isspace() for c in value):
        return False
    try:
        parsed = urlsplit(value)
        return bool(parsed.scheme == "https" and parsed.hostname and parsed.username is None
                    and parsed.port in (None, 443))
    except ValueError:
        return False


def _clock(value: object) -> int:
    if not isinstance(value, str):
        raise ValueError("Use a zone-bearing authority timestamp")
    time = datetime.fromisoformat(value)
    if time.tzinfo is None or time.utcoffset() is None:
        raise ValueError("Use a zone-bearing authority timestamp")
    return int(time.timestamp() * 1000)


def _scope(row: Mapping) -> dict:
    # Preserve the observed slot in the evidence. A changed title, slot,
    # city, venue or session requires fresh review, not blind URL reuse.
    return {key: row.get(key) for key in
            ("title", "city", "venue", "eventStartAt", "eventEndAt", "sessionId")}


def resolve_event_sessions(observations: Sequence[Mapping], *, curated_sessions: Sequence[Mapping]) -> dict:
    """Produce display candidates; do not publish or migrate saved plans."""
    rows = [row for row in observations if row.get("category") == "events"]
    by_alias = defaultdict(list)
    for row in rows:
        by_alias[binding_alias(row)].append(row)
    claims = Counter(member["alias"] for group in curated_sessions for member in group["members"])
    scopes = Counter((group["authorityNamespace"], group["authorityOccurrenceId"]) for group in curated_sessions)
    bindings, metadata, review = {}, {}, []
    for group in curated_sessions:
        scope_key = (group["authorityNamespace"], group["authorityOccurrenceId"])
        if scopes[scope_key] != 1 or not all(isinstance(v, str) and v.strip() for v in scope_key):
            raise ValueError("Missing or repeated curated session identity")
        start = _clock(group["startAt"])
        end = _clock(group["endAt"]) if group.get("endAt") else None
        if end is not None and end <= start:
            raise ValueError("Invalid authority interval")
        evidence = group["evidenceRefs"]
        if not evidence or not all(_https(url) for url in evidence) or not group.get("adjudicatedBy"):
            raise ValueError("Curated session must have reviewed HTTPS evidence")
        action_keys = set()
        for action in group["registrationOptions"]:
            key = (action.get("role"), action.get("kind"), action.get("url"))
            if (key[0] not in ROLES or key[1] not in KINDS or not _https(key[2])
                    or not _https(action.get("evidenceRef")) or not action.get("label") or key in action_keys):
                raise ValueError("Invalid or duplicate registration option")
            action_keys.add(key)
        for member in group["members"]:
            alias = member["alias"]
            actual = by_alias.get(alias, [])
            if not actual:
                continue
            if claims[alias] != 1:
                review.append({"alias": alias, "reason": "CONFLICTING_SESSION_BINDINGS"})
                continue
            if any(str(row.get("status") or "").upper() in {"CANCELLED", "CANCELED", "WITHDRAWN"}
                   for row in actual):
                # One mirrored listing cannot cancel an organizer session.
                # Keep that source separate until cancellation is vouched for.
                review.append({"alias": alias, "reason": "UNVERIFIED_CANCELLATION"})
                continue
            recorded = member["observedScope"]
            if any(_scope(row) != recorded for row in actual):
                review.append({"alias": alias, "reason": "OBSERVED_SCOPE_CHANGED"})
                continue
            if (not all(_https(member.get(k)) for k in ("sourceListing", "observedOutbound"))
                    or (member.get("canonicalOutbound") is not None and not _https(member["canonicalOutbound"]))
                    or any(row.get("url") != member["sourceListing"] for row in actual)
                    or recorded.get("city") != group["city"]
                    or not isinstance(recorded.get("eventStartAt"), int)):
                review.append({"alias": alias, "reason": "OBSERVATION_NOT_BOUND"})
                continue
            if recorded.get("eventStartAt") != start and not (
                _https(group.get("startTimeEvidence")) and member.get("clockDecision") == "authority_start_overrides_feed"
            ):
                review.append({"alias": alias, "reason": "START_CONFLICT"})
                continue
            bindings[alias] = {
                "authorityNamespace": scope_key[0], "authorityOccurrenceId": scope_key[1],
                "authorityRole": "editorial_verifier", "adjudicatedBy": group["adjudicatedBy"],
                "evidenceRefs": [*evidence, member["sourceListing"], member["observedOutbound"],
                                 member.get("canonicalOutbound", member["observedOutbound"])],
            }
            metadata[alias] = {
                "session": group, "start": start, "end": end,
                "source": {"id": actual[0]["id"], "listing": member["sourceListing"],
                           "outbound": member["observedOutbound"], "canonicalOutbound": member.get("canonicalOutbound"),
                           "observedScope": recorded},
            }
    resolved = resolve_observations(rows, trusted_bindings=bindings)
    cards = []
    for item in resolved["occurrences"]:
        aliases = item["sourceAliases"]
        representative = item["representativeObservation"]
        card = {
            "id": item["canonicalOccurrenceId"], "decision": item["decision"],
            "status": item["status"],
            "title": representative.get("title"), "startAt": representative.get("eventStartAt"),
            "endAt": representative.get("eventEndAt"), "venue": representative.get("venue"),
            "sourceIds": sorted({row["id"] for alias in aliases for row in by_alias[alias]}),
            "registrationOptions": [], "evidenceRefs": item["evidenceRefs"],
        }
        if item["decision"] == "VERIFIED_BINDING" and item["status"] == "ACTIVE":
            meta = metadata[aliases[0]]
            group = meta["session"]
            card.update(title=group["title"], startAt=meta["start"], endAt=meta["end"],
                        venue=group["venue"], timingNote=group.get("timingNote"), registrationOptions=group["registrationOptions"],
                        sources=[metadata[alias]["source"] for alias in aliases])
        cards.append(card)
    # Ordering matters for repeatable shadow receipts but never changes live rank.
    review.extend(resolved["reviewCandidates"])
    return {"mode": "SHADOW_ONLY", "observations": len(rows),
            "cards": cards, "review": sorted(review, key=lambda row: json.dumps(row, sort_keys=True))}
