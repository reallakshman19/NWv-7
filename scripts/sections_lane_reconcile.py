"""Keep independent lane provenance and never turn failed collection into fresh data."""
import re
from check_sections_recovery_gate import story_is_current
from prefetch_common import canonical_url, is_suppressed
HOUR = 3_600_000
WITHDRAWN = {"withdrawn", "removed", "expired", "retracted"}

def eligible(row, now, lane):
    if not story_is_current(row, now) or str(row.get("status", "")).lower() in WITHDRAWN:
        return False
    try:
        expiry = int(row.get("expiryAt") or 0)
    except (ValueError, TypeError):
        return False
    if str(row.get("timestampConfidence") or "").lower() in {"low", "unknown", "fallback"}:
        return False
    if str(row.get("publishedAtSource") or "").lower() in {"missing", "invalid", "fetch_time_fallback", "fetch_fallback", "fetchedat", "unknown", "updated_parsed"}:
        return False
    published = int(row["publishedAt"])
    if published < 10_000_000_000:
        published *= 1000
    text = str(row.get("title") or row.get("headline") or "") + " " + str(row.get("summary") or row.get("description") or "")
    live = bool(row.get("isBreaking") or row.get("breakingScore", 0) or
                re.search(r"^live\b|\b(live\s+blog|live\s+updates?|live\s+coverage|developing|ongoing)\b", text, re.I)
                or "/live/" in str(row.get("url") or row.get("link") or ""))
    if lane == "topStories" and not live and now - published > 12*HOUR:
        return False
    return (not expiry or expiry > now) and not is_suppressed(dict(row), "any")

def reconcile_lanes(current, previous, now):
    previous = previous if isinstance(previous, dict) else {}
    old_rows = previous.get("sections", {})
    old_meta = previous.get("sectionPublication", {})
    result, metadata, accepted = {}, {}, 0
    for lane, rows in current.items():
        withdrawn = {canonical_url(r.get("url", "")) for r in rows
                     if str(r.get("status", "")).lower() in WITHDRAWN}
        fresh = [r for r in rows if eligible(r, now, lane) and canonical_url(r.get("url", "")) not in withdrawn]
        if fresh:
            result[lane] = fresh
            metadata[lane] = {"fetchedAt": now, "status": "fresh"}
            accepted += 1
            continue
        old_at = int(old_meta.get(lane, {}).get("fetchedAt") or previous.get("fetchedAt") or 0)
        retained = [r for r in old_rows.get(lane, []) if eligible(r, now, lane)
                    and canonical_url(r.get("url", "")) not in withdrawn] if 0 <= now-old_at <= 12*HOUR else []
        result[lane] = retained
        metadata[lane] = {"fetchedAt": old_at if retained else 0,
                          "status": "retained" if retained else "unavailable"}
    return result, metadata, accepted
