# Sections continuity and publication forensics

The same reader keeps the newest usable Top Stories and World snapshots in
session memory per lane. The existing same-origin bundled snapshot is the cold
start fallback. The published authority still has a 12-hour freshness cutoff.
The reading-only copy has the existing 7-day retention bound, preserves original
dates, respects current filters and explicit expiry/retraction, and does not
participate in Top Stories ranking, story impressions, or Breaking alerts.
A bounded session record of explicit withdrawals is keyed by canonical publisher
URL and original snapshot time. A newer removal suppresses matching older
copies across lanes, even if its own lane has no other rows; unrelated stories
remain available. Absence alone is not treated as withdrawal.
Timeline/Newspaper retain their own reading and composition paths; the shared
reading-only panels are a last resort when those routes have no usable reports.

In Data Health, open **Existing dataset provenance and quality diagnostics**.
**Latest Sections refresh** distinguishes last observed browser fallback from
the current public snapshot. **Verify live snapshot** checks the served bytes
against the existing Pages receipt on demand; **Investigate Sections** opens
the existing trace search scoped to Sections. Producer history includes the
Sections content identity for correlation, not article contents. A browser
diagnostic is not a producer result. Old observations cannot prove the current
browser is behind; the UI calls them the *last observed fallback*.

For a read-only monitor outside GitHub Actions:

```
node scripts/sections_publication_watch.mjs https://YOUR-PAGES-HOST/YOUR-PROJECT/
```

Optionally pass a local JSON evidence file as the second argument. Supply
`source: {at,sha256}` only from the current qualified commit, and
`run: {startedAt,conclusion}` only from the collector run itself. Set
`historyObserved:true` and `missedSlot` only after the run list is known to
cover that scheduled slot and its grace window. List/API failure means not
observed, not missed. Times are Unix milliseconds. An optional session
`{at,contentHash}` can be correlated with the same snapshot identity.
The tool reports a suggested recovery route but never dispatches or publishes.
Use the existing catch-up collector if collection is overdue; if a qualified
source is ahead of public Pages bytes, use existing publication without a second
collection. Deduplicate alarms outside the application and verify a newer
live receipt before announcing recovery. No token belongs in the public app.

Replays in the focused tests use the December 7 incident clock, a corrupt or
expired snapshot, a publication mismatch, and late response ordering. CI and
preview pass/fail are not evidence of a live deployment.
To repeat the browser incident replay, build the static app and open Vite
preview on port 4198. Run node scripts/test_sections_reading_browser.mjs from
a checkout with incident commit 964b178. It serves that exact snapshot to
the compiled app under the incident clock and blocks external requests.
SECTIONS_REPLAY_BASE, NW_BROWSER and SECTIONS_REPLAY_BROWSER_CACHE are optional
overrides. On Windows use D: for browser temp and cache in the test session.
