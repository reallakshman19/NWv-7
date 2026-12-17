# Insight: optional Related coverage (draft)

This is a reader-only disclosure, separate from "Other angles on this issue." It is initially closed and appears in a selected ranked briefing only when directly related ranked briefings are available. The panel says they may cover different incidents. It shows each existing rank and the number of shared reports, opens that existing card, and moves keyboard focus to its heading. It neither hides a card, adds a duplicate card, changes order/score, nor alters Main. No new data fetch is needed to expand it; opening a briefing uses the existing detail loader.

The scope is limited to stories already visible in this edition. Both must have retained rank anchors. Require at least three common report URLs beyond those anchors, spanning at least two publisher hostnames, plus reciprocal membership or at least 25% shared reports on both sides. Hostnames are not independent reporting origins. Shared reports must also have at least two meaningful terms in both visible headlines. Discard boilerplate and bare years; retain meaningful mixed identifiers such as a summit label. A title alone cannot create a suggestion. No matching by location alone or transitive paths; no suggestions between already grouped alternatives or two source-confirmed episode cards. Counts are literal shared report URLs, not probabilities or incident verdicts.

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

## Different news cycles: corroboration guard added

Seventeen real editions dated December 12–15 were taken from Main's manifest history, including five before the mine incident. Across those editions, the original implementation proposed 38 pairs. One false association recurred in seven editions: a government-transition briefing acquired a suggestion for an unrelated regional conflict briefing because their broader report sets overlapped. Its first observed reproduction was #1 ↔ #8 in `a512a6f` with 20 shared source URLs. No attack details are needed to reproduce this test. The final guard removes all seven occurrences and withholds three plausible but weak visit-related links. It retains **28 of 38** suggestions, including the matched Carney/Modi visit coverage and shared summit coverage. All previously measured **31 of 31** Asansol links remain across the four previous editions. These are repeated editions, not 21 independent news environments or a universal accuracy estimate.

- Linux Chromium replays of actual publications `a512a6f` and `049131a` each passed at 1440, 390 and 320 px. The holdout links #4 to #5, and the previously mislinked #1 shows no panel. All ten cards remain available in their original order; disclosure adds zero publication requests.
- Desktop **recency-only** browser check on the genuine 102-briefing pool: the union update stays directly reachable at #5 with no Related coverage panel, #7 links to the displayed #8, and "Use published ranking" restores the original ten-card order. A separate actual-data replay evaluated 3,003 weight combinations in ten-point increments without changing the reordered list. The union briefing had no direct suggestions in 184 configurations. Three additional candidate pairs were outside the earlier Asansol source ledger; their headlines concerned related mine coverage, but exact incident membership was not independently verified and is not claimed here.
- Current release stays off. The coverage guard is not an incident merge rule. Thirteen expanded decision tests passed; the browser fixture can exercise the personal-ranking path with `RELATED_CHECK_PERSONAL=1` and the pinned candidate pool and detail files.
