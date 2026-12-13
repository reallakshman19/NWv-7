# PR300 — Insight presentation only
## 0. PR Mission Control
| Item | Value |
|---|---|
| Mission | Restore source-backed photographs and reader-friendly wording |
| Source | Owner screenshots 181010/181011, 2026-12-13 |
| PR | [#300](https://github.com/reallakshman19/NWv-7/pull/300) |
| Branch | fix/insight-reader-media-language |
| Base | b95fc4a68ba3901ff714a52c5a3724f9efb44eca |
| Production code HEAD | 97742a164b8c0b9083dd4edb3a05623bd800f44d |
| PR status | Draft; unmerged |
| Current stage | 3 — final presentation corrections |
| Last completed stage | 2 — original browser and publication replay |
| Engineering status | Final presentation corrections committed; new build inspections passed; decode and performance replay pending |
| Exact next action | Retrieve run 49064081150 and 49064081006, inspect photo delivery/decode and disclosure metrics, and compare base registry failures |

Handover in 60 seconds: previous 7/7 tests and 134/134 browser journeys passed; 8/10 complete mobile detail photos despite 10/10 metadata. Stage 3 opt-in actual image.decode() reveal, text-only pending/failed state, compact headline photo, stable props and no hidden mobile list images, simplified copy, and real request/decode/disclosure reporting are committed at 97742a164b8c0b9083dd4edb3a05623bd800f44d. Pages/Netlify inspection passed; actual candidate browser replay and full suite pending. Both NDTV anchors already have cropped and original URLs; do not fabricate new ones. Core intelligence untouched; do not merge.

## 1. Mission and Engineering Intent
News-reader presentation, not a story intelligence rebuild. Use existing photo candidates and recovery; exact anchor media only. Source dates, headline wording and evidence retained. Group repeated presentation labels without changing logical comparisons. No changes to source admission, ranking, membership, claim inference, milestones, preferences, or Main. No new browser data requests, paid service, or qualification gate.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Baseline audit | P0 | VALIDATED | 1 | 10 stories, 1 image URL |
| Archive metadata replay | P0 | VALIDATED | 2 | 18 real editions; 7 exact anchors with candidate URLs; no decode |
| Photo rendering | P0 | IMPLEMENTED | 2 | StoryPhoto via InsightReaderMedia in list and detail |
| Archive projection | P0 | IMPLEMENTED | 2 | Existing snapshot reads, isolated media map |
| Reader wording | P0 | IMPLEMENTED | 2 | Dated groups, expandable original pairs, descriptive source links |
| Targeted falsifiers | P0 | VALIDATED | 2 | 7/7 passed, CI run 49060569883 |
| Full app/browser | P0 | VALIDATED | 2 | 134/134 journeys, 7 widths; no JS errors; image completeness separately unresolved |
| Actual photo delivery | P0 | INVESTIGATING | 3 | Previous 8/10; both NDTV original and cropped URLs exist; instrumented actual response replay pending |
| Compact reader and decoded reveal | P0 | IMPLEMENTED | 3 | Opt-in StoryPhoto decode and route-scoped CSS |
| Performance and disclosure instrumentation | P1 | IMPLEMENTED | 3 | Existing replay extended; no new gate |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | Historical image loss | yes |
| ISS-002 | defect | P0 | IMPLEMENTED | Reader bypassed shared photo renderer | yes |
| ISS-003 | defect | P0 | IMPLEMENTED | Raw stages and repetitive evidence labels | yes |
| RISK-001 | risk | P0 | INVESTIGATING | Actual delivery and correct publisher attribution | yes |
| DEC-001 | decision | P0 | ACCEPTED | Separate presentation-only archive projection, no logic changes | yes |
| DEBT-001 | debt | P1 | DONE | New generated edition has 10/10 exact anchor image candidates | yes |
| ISS-004 | defect | P0 | INVESTIGATING | Two NDTV images missing despite candidates; partial cold captures | yes |
| RISK-002 | risk | P0 | INVESTIGATING | 2 full-suite registry/catalog test failures; not attributed to PR without base replay | no |

## Source evidence
Owner screenshots copied to [NWv7 shared folder](https://drive.google.com/drive/folders/1s5-YAH_fwxCnGEv_KqHBvmttTENpE4j0): [181010](https://drive.google.com/file/d/15jF_8iT8wLpno4WBqGQVVvPkxu-WX_2X/view), [181011](https://drive.google.com/file/d/1fuWuFpcoOlWMPxk8rpSr2NnU3RqQX6nI/view).
Exact match samples: Times of Oman 6fa28343; NDTV Gujarat 9053e0e5; Hindu dargah cfaae794; NDTV US-Israel a4c4f290; NDTV Canada cfaae794; BBC ed50f8a4; Hindu Modi tour 9053e0e5. Archive metadata independent replay used direct URL matching; no publisher requests/decode performed. Initial replay with invalid URL parser rejected before repeating with 10 distinct validated anchor keys.

## Stage 2 actual verification — 2026-12-13
- Tested commit: a6a00a0a46c111cc2c2efcf79db6121e1687eac0. [CI](https://github.com/reallakshman19/NWv-7/actions/runs/49060569883): 7/7 new media tests pass; 3139 passed, 2 failed, 16 skipped overall. Failures: insightCatalogRealCorpus.cert.test.js (cross-parent typed edges), insightStoryRegistry.cert.test.js (expired member pruning). Base reproduction pending; no core fixes made.
- [Insight Refresh](https://github.com/reallakshman19/NWv-7/actions/runs/49060569963): 15 rank editions computed, 4230 retained URLs, 243 ranked anchors, 10 selected. All 10 exact article media records present; alternate briefings 9/11 with media. This is a newer edition, not identical to original screenshot.
- [Actual browser/replay ZIP on Drive](https://drive.google.com/file/d/1sK8DvCYvwCzRdy826E0HizrcbVbbFIyW/view): 135 PNGs, 134/134 journeys, 7 widths (320,360,390,430,1024,1440,1920); 70 story detail visits, no JS errors, no additional publication requests on expansion. Mobile 390 detail 8/10 complete visible images; NDTV stories 4 and 6 absent. Cold captures show partial photos; replay measured story readiness rather than image decode. No claim of confirmed publisher blocking.
- Main production replay 30 samples each at 1440 and 390: ranked order parity true. Ranked p95 1358→1372 ms desktop, 1231→1252 ms mobile. Main content p95 1245→1245 desktop, 988→1069 mobile; not proof of zero regression.
- First story payload 3 milestone pairs, grouped into 2 displayed development stages; 23 visible relationship paths (17 event references, 4 response links, 2 shared-context links), 33 raw paths. Checked against detail data and screenshots; actual nested disclosure clicks not verified. No confirmed same-occurrence group for the two NDTV anchors; do not borrow an unrelated photo.
- Pages and Netlify build/inspection passed; Pages publish skipped, no merge.
## Next production batch
1. Capture response status and decode outcome for both NDTV anchors and all 10 list/detail photos; reuse existing retry logic.
2. Use decoded-state presentation to prevent partial paints; inspect 7 widths after settled photos.
3. Verify all 3 milestone pairs and 23 visible relationship links through actual disclosures.
4. Reproduce both suite failures on pinned base; report separately rather than modifying intelligence.
5. Recheck 30 Main startup samples per desktop/mobile and exact same-input Insight publication parity.
Status: draft, unmerged. Actual browser/replay completed; photo completeness and full suite remain unresolved. No new production changes in this verification checkpoint.

## Stage 3 — UI-06–10 production batch
Production checkpoint 97742a164b8c0b9083dd4edb3a05623bd800f44d. No changes to ranking, source membership, event identity, claim logic, producer or Main data retrieval. Nine changed files, all UI or existing browser replay. Shared StoryPhoto has opt-in decodeBeforeReveal; non-Insight callers do not opt in. Loading figure is out of normal grid flow; compact decoded picture sits beside headline; absent media leaves full text width. Existing fallback/cache behavior retained. Stable media map and no hidden mobile list pictures. Human-readable labels, latest development first, technical details collapsed, original pairs preserved. Photo response/status/content-type/failure and natural dimensions/credit recorded by existing Chromium replay; no interceptions. Real nested disclosures opened at 390 and 1440. Photo diagnostics advisory, no release gate added.
Source-level falsifiers: 7/7 (C1 no intelligence modules changed; C2 decode opt-in; C3 stale decode ignored; C4 loading image no blank column; C5 no hidden mobile list media; G1 actual network observation without interception; G2 all source pairs retained). These are static checks, not fresh runtime evidence. Previous runtime 7/7 belongs to a6a00a0, not this checkpoint.
New workflows: [Insight replay](https://github.com/reallakshman19/NWv-7/actions/runs/49064081150), [performance](https://github.com/reallakshman19/NWv-7/actions/runs/49064081006), [CI](https://github.com/reallakshman19/NWv-7/actions/runs/49064081012); Pages and Netlify inspection passed. Local repository clone fails DNS; cannot supply fresh screenshots before actual runner produces them. Two old test failures not yet established on base. Exact NDTV delivery diagnosis remains pending; no new source URLs invented.
### Next five tasks
1. Read exact-head CI and 140 list/detail photo measurements (10 stories × 7 widths × 2); diagnose two NDTV original/cropped attempts.
2. Inspect seven fresh captures and compare visible decoded photos, no blank columns or partial paints.
3. Verify all milestone pairs and relationship paths from actual edition at 390/1440 against original payload.
4. Compare 30 paired Main samples at 390/1440 and reproduce two registry/catalog failures on pinned base; leave core unchanged.
5. Consolidate actual evidence to Drive and prepare owner approval summary; no merge without Approved.
Status: draft, unmerged, production implementation committed, fresh runtime validation pending.