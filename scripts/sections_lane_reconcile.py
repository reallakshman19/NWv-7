"""Keep independent lane provenance and never turn failed collection into fresh data."""
from check_sections_recovery_gate import story_is_current
from prefetch_common import canonical_url, is_suppressed
HOUR = 3_600_000
WITHDRAWN = {"withdrawn", "removed", "expired", "retracted"}

def eligible(row, now):
    if not story_is_current(row, now) or str(row.get("status", "")).lower() in WITHDRAWN:
        return False
    try:
        expiry = int(row.get("expiryAt") or 0)
    except (ValueError, TypeError):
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
        fresh = [r for r in rows if eligible(r, now) and canonical_url(r.get("url", "")) not in withdrawn]
        if fresh:
            result[lane] = fresh
            metadata[lane] = {"fetchedAt": now, "status": "fresh"}
            accepted += 1
            continue
        old_at = int(old_meta.get(lane, {}).get("fetchedAt") or previous.get("fetchedAt") or 0)
        retained = [r for r in old_rows.get(lane, []) if eligible(r, now)
                    and canonical_url(r.get("url", "")) not in withdrawn] if 0 <= now-old_at <= 12*HOUR else []
        result[lane] = retained
        metadata[lane] = {"fetchedAt": old_at if retained else 0,
                          "status": "retained" if retained else "unavailable"}
    return result, metadata, accepted
