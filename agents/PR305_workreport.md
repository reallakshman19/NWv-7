# Insight age degradation R01

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Source-dated age degradation within Insight only |
| Source | Owner approved day 1=1, day 3=10 concept, Dec 15 2026 |
| PR | 305 (draft) |
| Branch | feat/insight-age-degradation-r01 |
| Base | 282abaab87e89dea6bdc66901642b180ba3a3701 |
| Stage | 3 — integrated age validation passed; legacy regression diagnosis |
| Status | IN_PROGRESS |
| Exact next action | Confirm legacy registry source-admission replay; V1.1a runtime execution remains unobserved |

## 1. Mission and engineering intent
Preserve Main Top50 custody and five-day source history while reducing stale priority. Use the approved day penalties, existing source-backed differences and milestones, not refreshed RSS clocks. Personal ranking must preserve the same policy. No fabricated facts, no new source engine.

## 2. Mission status
| Work | Priority | Status | Evidence |
|---|---|---|---|
| RD01 curve | P0 | IMPLEMENTED | Configured policy |
| RD02 material clock | P0 | IMPLEMENTED | Existing source evidence |
| RD03 real edition replay | P0 | VALIDATED | 249 ranked reports, 67 eligible briefings, 52 issues |
| RD04 falsifiers | P0 | VALIDATED | 8/8 actual Node tests on NWv-7 |
| RD05 UI and parity | P0 | IN_PROGRESS | NWv-7 133/133 browser journeys; V1.1a native CI absent |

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

## RD09–12 — exact integrated replay
At ca8d73cd3fffb8084cd8acda2c891bce0811ad3a, Insight workflow 49462870566 job 152264017580 confirmed eight age Node tests, 133/133 real browser journeys, seven viewports, no page errors, all 17 exercised structural checks (two unobserved dimensions), 52 issues from 67 briefings, Top10 two replacements, Main rank evidence unchanged. CI 49462870466 job 152264017029 still fails one legacy cross-parent registry assertion (3160 passed, 17 skipped); prior exclusion change insufficient. Target id 3be3d1e2a19ce0e4 is an actual G20 source report. Test now independently assesses all source admission predicates, including actual parent membership, hidden duplicate exclusion and HTTP URL authority, and prints exact exclusion reasons before asserting. No production registry changes; not yet established which predicate explains the observed failure. Add unchanged real positive edition from 821740e70e3d643b0bf14870b6482592c76a9e3b, original blob 1772987c3b29daf4e033fa928e288763c9df1918, 1000 reports, source clock 2026-12-15T02:17:44.985Z, prior job 152240995012 reported 13 direct edge checks. Additional positive replay prevents vacuous acceptance; candidate execution pending. V1.1a remains draft and Actions absent. No merge.
