#!/usr/bin/env bash
# Source-owned transaction, executed only from the trusted main workflow.
# The cross-repository token is confined to this step.
set -euo pipefail
target=${1:?target checkout required}
transaction=${2:?source-owned publication helper required}
cd "$target"
git add -A -- data/insight-story-first public/newsdata/insight_story_first
if git diff --cached --quiet; then echo "No independent Insight data changes."; exit 0; fi
if [[ -z "${V11A_INSIGHT_TOKEN:-}" ]]; then
 echo "::warning::V11A_INSIGHT_TOKEN is not configured; independent candidate computed but not published."
 exit 0
fi
remote=$(git remote get-url origin)
case "$remote" in
 https://github.com/reallakshman19/NewsnWeather_V1.1a-|https://github.com/reallakshman19/NewsnWeather_V1.1a-.git) ;;
 *) echo "Unexpected destination remote"; exit 1 ;;
esac
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
# No skip-ci marker on public projection changes: Netlify Git integration
# must deploy even when destination GitHub Actions are disabled.
if git diff --cached --quiet -- public/newsdata/insight_story_first; then
 git commit -m "data(insight): independent V1.1a private ledger [skip ci]"
else
 git commit -m "data(insight): independent V1.1a publication from NWv-7 runner"
fi
auth=$(printf 'x-access-token:%s' "$V11A_INSIGHT_TOKEN" | base64 -w0)
echo "::add-mask::$auth"
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0=http.https://github.com/.extraheader
export GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $auth"
unset V11A_INSIGHT_TOKEN auth
bash "$transaction" data/insight-story-first public/newsdata/insight_story_first
