"""Read actual archived publication, optionally query real publisher metadata.
Never publishes or changes the source snapshot. Output is advisory evidence."""
import argparse
import json
from pathlib import Path
from insight_media_recovery import enrich_insight_media
from insight_json_contract import compute_snapshot_content_hash

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--metadata', action='store_true')
    parser.add_argument('--output', required=True)
    parser.add_argument('--recovered-publication', help='Optional isolated preview publication, never a production write')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    snapshot = json.loads((root/'public/newsdata/insight_latest.json').read_text())
    sections = json.loads((root/'public/newsdata/sections_latest.json').read_text())
    policy = json.loads((root/'config/insight_policy.json').read_text())
    if not args.metadata:
        policy['mediaMetadataBudget'] = 0
    rows = snapshot['stories']
    original = [(r.get('id'), r.get('title'), r.get('summary'), r.get('publishedAt'), r.get('url')) for r in rows]
    result = enrich_insight_media(rows, sections, snapshot['fetchedAt'], policy)
    assert original == [(r.get('id'), r.get('title'), r.get('summary'), r.get('publishedAt'), r.get('url')) for r in rows], 'Media changed editorial evidence'
    result['snapshotFetchedAt'] = snapshot['fetchedAt']
    result['metadataEnabled'] = args.metadata
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, indent=2)+'\n')
    if args.recovered_publication:
        snapshot['contentHash'] = compute_snapshot_content_hash(rows)
        snapshot['mediaRecovery'] = result
        preview = Path(args.recovered_publication)
        preview.parent.mkdir(parents=True, exist_ok=True)
        preview.write_text(json.dumps(snapshot, ensure_ascii=False)+'\n')
    print('INS_UI_MEDIA_AUDIT '+json.dumps(result))

if __name__ == '__main__':
    main()
