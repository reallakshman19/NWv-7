# Insight age degradation R01

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Source-dated age degradation within Insight only |
| Source | Owner approved day 1=1, day 3=10 concept, Dec 15 2026 |
| PR | 305 (draft) |
| Branch | feat/insight-age-degradation-r01 |
| Base | 282abaab87e89dea6bdc66901642b180ba3a3701 |
| Stage | 2 — implemented; execution pending |
| Status | IN_PROGRESS |
| Exact next action | Run actual pinned edition tests and integrated producer/browser replay |

## 1. Mission and engineering intent
Preserve Main Top50 custody and five-day source history while reducing stale priority. Use the approved day penalties, existing source-backed differences and milestones, not refreshed RSS clocks. Personal ranking must preserve the same policy. No fabricated facts, no new source engine.

## 2. Mission status
| Work | Priority | Status | Evidence |
|---|---|---|---|
| RD01 curve | P0 | IMPLEMENTED | Configured policy |
| RD02 material clock | P0 | IMPLEMENTED | Existing source evidence |
| RD03 real edition replay | P0 | IN_PROGRESS | Committed reader bytes |
| RD04 falsifiers | P0 | IMPLEMENTED | 5 critical and 2 general |
| RD05 UI and parity | P0 | IMPLEMENTED | Both native producers |

## 3. Engineering item register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | INVESTIGATING | Historical continuity may dominate fresh reporting | yes |
| DEC-001 | decision | P0 | ACCEPTED | Rank penalty after distinct-issue grouping, not Main rank changes | yes |
| RISK-001 | risk | P0 | INVESTIGATING | Rolling window can lose original witnesses; retain scoped source clock | yes |
| RISK-002 | risk | P0 | INVESTIGATING | V1.1a Actions availability | paired |

## Stage 2 implementation
- Policy 0/4.5/9/13.5/18 applied after distinct issue grouping; both producer and personal order use the same function. Actual ordinal may differ due to competition. Source timestamps and existing material progression only, not refresh clocks.
- Prior complete pool carries scope-compatible original clocks and material events; immutable Main rank evidence unchanged. Older editions remain readable without age metadata.
- Seven genuine-edition falsifier tests written, execution pending. Native fixture and shared actual progression witness pinned by content digest. V1.1a runner availability still unverified.

## RD06–08 integrated replay and correction
Original exact head 71b7d54a3def98b8675a31894210f040754d704a: 7/7 targeted Node tests, actual semantic reader 249 ranked candidates, 67 eligible briefings, 10 selected, 16 editions. Full CI 3160 passed / 1 failed / 17 skipped, legacy registry typed-edge test used lineage keys without checking source eligibility. Corrected test retains assertion for current eligible edges and asserts excluded edge cannot become a witness; no production registry change. Actual Chromium 132/133 journeys at 7 widths; personalization expected old ranking and timed out. Integrated rank replay G3 old ordering false; all other exercised structural checks passed, two unobserved. Updated independent verification oracle derives base issue rank, age penalty and adjusted order, compares actual output and emits before/after selection. Preserves exact score and source assertions. Exact-scope anchor rotation now retains original clock; added regression. New execution pending. No merge.
