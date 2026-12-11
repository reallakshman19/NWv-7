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
