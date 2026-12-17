"""Build a small loopback-only preview payload from the SHA-verified replay."""
import json
import sys
from pathlib import Path

from replay_upahead_event_sessions import replay

if __name__ == "__main__":
    snapshot_path, target_path = map(Path, sys.argv[1:])
    result = replay(snapshot_path)
    card_fields = ("id", "title", "startAt", "endAt", "venue", "timingNote",
                   "registrationOptions", "sources")
    payload = {
        "schemaVersion": "upahead-event-review/v1",
        "fetchedAt": json.loads(snapshot_path.read_bytes())["fetchedAt"],
        "sourceSha256": result["sourceSha256"],
        "sessions": [{k: card[k] for k in card_fields} for card in result["cards"]
                     if card["decision"] == "VERIFIED_BINDING" and card["status"] == "ACTIVE"],
    }
    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
