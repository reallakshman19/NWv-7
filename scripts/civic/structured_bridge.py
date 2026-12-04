"""Read existing public-source collectors without modifying UpAhead."""
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from upahead_local_collectors import collect_local_source

if __name__ == "__main__":
    source = sys.argv[1]
    if source not in ("tneb-shutdowns", "imd-nowcast", "oman-warnings"):
        raise ValueError("Unsupported civic structured source")
    items, health = collect_local_source(source, int(sys.argv[2]))
    print(json.dumps({"items": items, "health": health.get(source, {})}, ensure_ascii=False))
