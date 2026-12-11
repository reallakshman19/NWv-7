# INS-UI-R01 work report

## 0. PR Mission Control
Mission: reader-first Insight with crisp source-grounded summary and dynamic media. Base: 9d624fa40d3ff80c56b8dc9c04d42b4df702871c. Branch: feat/ins-ui-r01-editorial-reader. PR #291 (draft). Stage 2: PR opened; report renamed. Stage 3: production continuation. No merge or deploy.

Handover: PR290 merged; separate branch avoids concurrent candidate edits. Desktop and mobile only; tablet-specific design excluded. Current task: production projection, media intake and responsive rendering.

## 1. Mission and engineering intent
Preserve engine, attribution, chronology and uncertainty. Reuse publisher media utilities. No mock images, no unsupported facts or gates. Keep diagnostics reachable.

## 2. Mission status
UI-01 IN_PROGRESS; UI-02 IN_PROGRESS; UI-03 NOT_STARTED.

## 3. Engineering item register
ISS-001 technical jargon precedes news. ISS-002 repeated content. ISS-003 Insight RSS collector does not retain media. DEC-001 use common media utilities and existing editorial projection. RISK-001 media rights and missing media; only publisher-supplied images, graceful text-only. RISK-002 browser validation unavailable locally until checkout available.

## 4. Batch UI-04/05/06, 11 December 2026
Owner: crisp data and summaries; desktop/mobile only. Prior candidate a9d4eb2eb24a7a4d0f99fc7722a5e424832da359: lint/unit/build job 149790364544 successful; full CI still running at inspection. 1,000 Insight rows with zero images, 287 Sections rows with 266 images, 35 exact article URL matches (before URL/provenance checks). DEC-002 optional read-only Sections media index with exact direct URL only, no blocking or extra publisher fan-out. DEC-003 two total findings (four in Expanded), not two per section; preserve source scope, agency credit, relay and full evidence. DEC-004 actual decoded portrait sizing, compact reading controls and mobile focus. UI-04 IMPLEMENTED; UI-05 IMPLEMENTED; UI-06 browser matrix authored, execution pending. CI advisory uses actual compiled app and published corpus. No mock images. Network unavailable for local checkout; Chromium Actions used. No merge or deployment requested.
Next: check exact candidate CI + 24 desktop/mobile journeys, quantify actual image matches and decoded/fallback counts, correct observed problems and verify adjacent tabs. 

## 5. UI-07/08/09 screenshot-driven correction
Prior exact candidate bb4a8da45aabaebb9ac9bdf60bcac511471371d5: browser 20/24 checks, 0/4 completed viewport journeys; image controls timed out at each width; 0 photo elements in captured stories. Unit 5/6, one mismatch between URL fragment and intentionally stripped fragment. CI lint 4 React purity errors (Date.now in useMemo). Actual desktop and mobile screenshots reviewed: headline too large on mobile; default brief repeated headline variations. ISS-004 render clock purity; ISS-005 explicit control accessible labels; ISS-006 insufficient image availability on local preview; ISS-007 repetitive headline angles. Implemented stable edition clock, labelled controls, reading-only bundled snapshot fallback, original publisher excerpt when strict selection lacks a lead, strict excerpt angles only in compact overview, mobile type sizing. Added targeted real-media browser probe without forcing image presence or using mocks. Test rerun required. No merge. Prior screenshot artifact https://github.com/reallakshman19/NWv-7/actions/runs/48728957196/artifacts/16493984105. Next inspect exact head checks, decode outcomes and 20 real story editorial content; address remaining actual failures.

## 6. Owner-directed continuous overview
Prior exact head 384630f4d95fe2b8756aedf338ed5de160a6999a: all non-skipped workflows passed; real browser 24/24, targeted unit 7/7, 35 exact media matches, decoded publisher image at each of 4 widths. Screenshot review showed duplicate selected photo and abbreviated source sentence. Owner revised: eliminate four subtabs; three inline icon disclosures, angle labels for stories/findings, visible timeline. Implemented single always-visible Overview with three accessible toggles, claim-derived angle labels (neutral when unclassified), latest-first publication timeline with source attribution and configurable 1/3/5 entries, existing evidence preserved. Reuses existing source assertion and transition logic. Media collector reuses existing bounded publisher metadata enrichment on fresh direct rows, copies media fields only, keeps text untouched. Desktop selected list photo suppressed; detail hero prioritized over expansion photos. New full-engine 20-story case and existing Chromium checks adapted. Pending exact candidate execution; live acquisition gain unmeasured. No merge. Next: inspect new screenshots and test logs, measure upstream media coverage and actual image decode/fallback; refine content and responsive disclosure based on real evidence.
