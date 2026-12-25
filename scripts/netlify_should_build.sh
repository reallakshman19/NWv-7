#!/usr/bin/env bash
# Netlify asks this before a build: 0 = skip, 1 = build. See docs/operations/NETLIFY_RELEASE.md.
# News and data files reach the site through the passes in netlify.toml, so only a change to the app needs a build.
last="${CACHED_COMMIT_REF:-}"
now="${COMMIT_REF:-HEAD}"
# The first build, a build without cache, or a last build that is no longer known: build.
if [ -z "$last" ] || [ "$last" = "$now" ] || ! git cat-file -e "$last^{commit}" 2>/dev/null; then exit 1; fi
if git diff --quiet "$last" "$now" -- . \
  ':(exclude)public/newsdata' ':(exclude)public/data' ':(exclude)data' ':(exclude)reports' \
  ':(exclude)benchmarks' ':(exclude)docs' ':(exclude).github' ':(exclude)*.md'; then
  echo "Only news, data or notes changed: no build needed."
  exit 0
fi
exit 1
