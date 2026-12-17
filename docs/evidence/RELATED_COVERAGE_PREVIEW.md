# Insight: optional Related coverage (draft)

This is a reader-only disclosure, separate from "Other angles on this issue." It is initially closed and appears in a selected ranked briefing only when directly related ranked briefings are available. The panel says they may cover different incidents. It shows each existing rank and the number of shared reports, opens that existing card, and moves keyboard focus to its heading. It neither hides a card, adds a duplicate card, changes order/score, nor alters Main. No new data fetch is needed to expand it; opening a briefing uses the existing detail loader.

The scope is limited to stories already visible in this edition. Both must have retained rank anchors. Require at least three common report URLs beyond those anchors, spanning at least two publisher hostnames, plus reciprocal membership or at least 25% shared reports on both sides. Hostnames are not independent reporting origins. No matching by title, location, topic, or transitive paths; no suggestions between already grouped alternatives or two source-confirmed episode cards. Counts are literal shared report URLs, not probabilities or incident verdicts.

## Actual edition replay

| Pin | Ranked cards | Related links between cards |
|---|---:|---:|
| `46d2647` | 10 | 9 |
| `5c2ee8d` | 10 | 8 |
| `51c53ff` | 10 | 8 |
| `049131a` | 10 | 6 |

All 31 suggested pairs were between previously source-reviewed Asansol briefings. In the 14:14 Muscat edition all five related cards (#2–#6) offer at least one direct link. The other five have no suggestions. These overlapping archival editions share reports and are not independent examples of all news coverage. The reviewed Asansol ledger is used only as the audit oracle, not by the browser feature. The live edition remains unchanged; the draft does not merge any incidents.

## Reproduction

- `node --test tests/insight-related-coverage.test.mjs`
- `node scripts/insight-story-first/related-coverage-browser-replay.mjs IMMUTABLE_EDITION_DIR OUTPUT_DIR` mounts genuine publication files read-only into a loopback Vite server. Include the manifest and its detail JSONs.
- Browser acceptance verifies the actual Main/Insight routes, initial disclosure state, stable list after expand and navigation, keyboard focus, narrow-width overflow and an unrelated briefing with no panel. A production build is separate from browser coverage.

**Measured browser result:** Chromium 147 on Linux, 1440, 390 and 320 px: all three journeys passed on the genuine 14:14 edition (manifest SHA-256 `c48a466c58c3a27942f982df660a07eaee6ffaa8d4faee5ec5a1af7f307dc19f`). Rank #2 disclosed three related briefings and opened rank #3 by keyboard; focus moved to its heading. All 10 ranked cards and their order were unchanged, disclosure made zero additional publication requests, and unrelated selection displayed no panel. No horizontal overflow or page exceptions occurred. Main startup made no Insight publication request. This is local Linux Chromium evidence, not installed Windows Chrome acceptance or deployment.

Local production build passed. Nine new rule tests and 31 retained incident/attribution tests passed.
