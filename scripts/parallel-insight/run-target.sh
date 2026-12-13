#!/usr/bin/env bash
# Run the destination's own engine. No write credentials in this process.
set -euo pipefail
target=${1:?target checkout required}
source=${2:?original acquisition directory required}
ranks=${3:?original Sections history required}
cd "$target"
export INSIGHT_RANK_ARCHIVE="$ranks"
# A source clock older than the destination's completed evidence cannot
# replace it. This is preservation, not a requirement for UI availability.
if ! node --input-type=module - "$source" <<'NODE'
import {readFileSync} from 'node:fs';
const input=JSON.parse(readFileSync(process.argv[2]+'/parallel-source-receipt.json'));
for(const file of ['data/insight-story-first/manifest.json','public/newsdata/insight_story_first/manifest.json']){
 try{const prior=JSON.parse(readFileSync(file));if(prior.referenceMs>input.referenceMs){console.warn('Retaining newer destination publication:',file);process.exit(75);}}
 catch(error){if(error.code!=='ENOENT')throw error;}
}
NODE
then
  echo "::warning::Retaining destination data; source clock unavailable or regressed."
  exit 0
fi
node scripts/publish_insight_story_first_ledger.mjs --source "$source"
if python -m pip install --disable-pip-version-check -r scripts/insight-story-first/requirements.txt; then
  python scripts/insight-story-first/semantic_embeddings.py || echo "::warning::Semantic update unavailable; existing engine fallback applies."
else
  echo "::warning::Semantic dependencies unavailable; existing engine fallback applies."
fi
node scripts/publish_insight_story_first_reader.mjs --source "$source"
node scripts/insight-story-first/check-native-publication.mjs public/newsdata/insight_story_first
