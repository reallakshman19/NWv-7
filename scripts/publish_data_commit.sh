#!/usr/bin/env bash
# Publish the producer's already-created single commit to Main. Each caller
# supplies its complete dataset pathspec, including unchanged companion files.
set -euo pipefail
if (($# == 0)); then
  echo 'Usage: publish_data_commit.sh <owned Git pathspec>...' >&2
  exit 2
fi
attempts=${DATA_PUBLISH_ATTEMPTS:-16}
[[ "$attempts" =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid DATA_PUBLISH_ATTEMPTS' >&2; exit 2; }
ref=refs/heads/main
candidate=$(git rev-parse HEAD)
base=$(git rev-parse HEAD^)
# Fail on an invalid transaction, never accidentally publish source changes.
if ! cmp -s <(git diff --no-renames --name-only -z "$base" "$candidate") \
            <(git diff --no-renames --name-only -z "$base" "$candidate" -- "$@"); then
  echo 'Publication contains paths outside its declared dataset' >&2
  exit 2
fi
# The site build refuses the whole release over one unfit file. Stop that file
# here, so the last good data stays and every other update still goes out.
git diff --no-renames --name-only -z "$base" "$candidate" |
  node "$(dirname -- "${BASH_SOURCE[0]}")/check_data_commit.mjs"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
git diff --binary --full-index --no-renames "$base" "$candidate" > "$tmp/change.patch"
git show -s --format=%B "$candidate" > "$tmp/message"
# Distinguish a real difference from a Git error.
same_scope() {
  local rc=0
  git diff --quiet "$1" "$2" -- "${@:3}" || rc=$?
  if ((rc > 1)); then exit "$rc"; fi
  return "$rc"
}
for ((attempt=1; attempt<=attempts; attempt++)); do
  if git fetch --no-tags origin "$ref"; then
    latest=$(git rev-parse FETCH_HEAD)
    if same_scope "$candidate" "$latest" "$@"; then
      echo "publication=already_present remote=$latest candidate=$candidate"
      exit 0
    fi
    if ! same_scope "$base" "$latest" "$@"; then
      # No ordering inference from Git timestamps: a different revision of any
      # owned file requires new acquisition against latest Main, not a merge.
      echo "::warning::publication=overlap_reacquire remote=$latest base=$base candidate=$candidate"
      exit 75
    fi
    if [[ "$latest" == "$base" ]]; then
      commit=$candidate
    else
      # Replay the original exact patch onto the latest tree without changing
      # the collector's worktree, index, HEAD, or acquisition base.
      tree=$(export GIT_INDEX_FILE="$tmp/index"; rm -f "$GIT_INDEX_FILE";
        git read-tree "$latest" && git apply --cached --binary "$tmp/change.patch" && git write-tree)
      commit=$(GIT_AUTHOR_NAME="$(git show -s --format=%an "$candidate")" \
        GIT_AUTHOR_EMAIL="$(git show -s --format=%ae "$candidate")" \
        GIT_AUTHOR_DATE="$(git show -s --format=%aI "$candidate")" \
        git commit-tree "$tree" -p "$latest" -F "$tmp/message")
    fi
    # A normal push is the compare-and-swap: another writer winning between
    # fetch and push is rejected. Never force and never merge an owned group.
    if git push origin "$commit:$ref"; then
      echo "publication=published commit=$commit base=$latest candidate=$candidate attempts=$attempt"
      exit 0
    fi
  fi
  if ((attempt < attempts)); then sleep "${DATA_PUBLISH_RETRY_SECONDS:-1}"; fi
done
echo "::warning::publication=retry_exhausted candidate=$candidate attempts=$attempts" >&2
exit 75
