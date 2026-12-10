"""Preserve observed versions of the SAME article within existing publication limits."""
import hashlib
import json

def revision_id(row):
    payload = [row.get("url"), row.get("title"), row.get("summary")]
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()

def _size(value):
    return len(json.dumps(value, ensure_ascii=False).encode("utf-8"))

def attach_revision_history(previous, current, observed_at, retain_hours, max_bytes):
    """No additional stories, fabricated facts, or storage. Budget history, not news."""
    previous_by_key = {(row.get("id"), row.get("url")): row for row in previous.get("stories", [])
                       if row.get("id") and row.get("url")}
    previous_clock = previous.get("generatedAt") or previous.get("fetchedAt")
    cutoff = observed_at - retain_hours * 3600000
    output = dict(current)
    rows = [dict(row) for row in current.get("stories", [])]
    output["stories"] = rows
    histories = []
    for row in rows:
        prior = previous_by_key.get((row.get("id"), row.get("url")))
        row.pop("revisionHistory", None)
        row.pop("revisionObservedAt", None)
        row.pop("revisionId", None)
        if not prior:
            continue
        history = [dict(item) for item in prior.get("revisionHistory", [])
                   if isinstance(item, dict) and cutoff <= (item.get("replacedAt") or 0) <= observed_at
                   and cutoff <= (item.get("observedAt") or 0) <= (item.get("replacedAt") or 0)
                   and cutoff <= (item.get("publishedAt") or 0) <= observed_at and item.get("revisionId")]
        current_id = revision_id(row)
        previous_id = revision_id(prior)
        prior_observed = prior.get("revisionObservedAt") or previous_clock
        changed = current_id != previous_id
        if changed and isinstance(prior_observed, (int, float)) and cutoff <= prior_observed < observed_at and cutoff <= (prior.get("publishedAt") or 0) <= observed_at:
            history.append({"revisionId": previous_id, "observedAt": prior_observed,
                            "replacedAt": observed_at, "publishedAt": prior.get("publishedAt"),
                            "title": prior.get("title") or "", "summary": prior.get("summary") or ""})
        if history:
            histories.append((max(item["replacedAt"] for item in history), row, history, current_id,
                              observed_at if changed else prior_observed))
    remaining = max(0, max_bytes - _size(output))
    for _, row, history, current_id, current_clock in sorted(histories, key=lambda x: x[0], reverse=True):
        # Use the existing byte budget; newest versions are preferentially retained.
        chosen = []
        for item in sorted(history, key=lambda x: (x["replacedAt"], x["observedAt"]), reverse=True):
            addition = {"revisionHistory": [item, *chosen], "revisionId": current_id,
                        "revisionObservedAt": current_clock}
            delta = _size({**row, **addition}) - _size(row)
            if delta <= remaining:
                chosen = [item, *chosen]
        if chosen:
            addition = {"revisionHistory": chosen, "revisionId": current_id, "revisionObservedAt": current_clock}
            remaining -= _size({**row, **addition}) - _size(row)
            row.update(addition)
    return output
