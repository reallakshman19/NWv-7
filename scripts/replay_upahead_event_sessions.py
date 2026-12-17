"""Read-only replay of the exact published input and reviewed event custody."""
import hashlib
import json
import sys
from pathlib import Path

from upahead_identity.event_sessions import resolve_event_sessions

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "benchmarks/upahead/event-sessions/chennai-dec17.json"


def replay(snapshot_path):
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    published = Path(snapshot_path).read_bytes()
    if hashlib.sha256(published).hexdigest() != fixture["sourceSha256"]:
        raise ValueError("Unexpected archived publication bytes")
    snapshot = json.loads(published)
    if snapshot["fetchedAt"] != fixture["fetchedAt"]:
        raise ValueError("Unexpected archived observation clock")
    result = resolve_event_sessions(snapshot["items"], curated_sessions=fixture["curatedSessions"])
    verified = [card for card in result["cards"] if card["decision"] == "VERIFIED_BINDING"]
    assert sorted(len(card["sourceIds"]) for card in verified) == [3, 4]
    assert all(len(card["sourceIds"]) == 1 for card in result["cards"]
               if set(card["sourceIds"]).intersection(fixture["controlIds"]))
    assert len(result["cards"]) == result["observations"] - 5 and not result["review"]
    return {**result, "sourceCommit": fixture["sourceCommit"], "sourceSha256": fixture["sourceSha256"]}


if __name__ == "__main__":
    print(json.dumps(replay(sys.argv[1]), indent=2, ensure_ascii=False))
