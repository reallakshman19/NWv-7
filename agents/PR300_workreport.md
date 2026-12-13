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
| Engineering status | Final Chromium and 60-pair Main replay verified; 112/140 photo displays decoded; two NDTV image sources rejected by Chromium; full-suite two failures remain |
| Exact next action | Owner decision on draft PR300; separately investigate original catalog failure and narrow shared-header clipping; no merge without explicit approval |

Handover in 60 seconds: production 97742a16; final run 49064081150 passed, 134/134 journeys, 135 PNGs, 140 photo observations (112 decoded and correctly attributed, 28 text-only), zero errors or layout warnings. Both NDTV articles' original and cropped URLs rejected by Chromium ERR_BLOCKED_BY_ORB, 14 failures per URL. All 3 milestone pairs/6 source links and 23 relationship links opened at 390/1440. Main 30 paired samples at each width, ranking parity, content p95 +3.1% mobile/+3.8% desktop. Shared header clipped at 320–360; catalog and retention test failures remain (retention fixture contradiction proven). All replay artifacts on Drive. No new coding or merge; await owner decision.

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
| Targeted falsifiers | P0 | VALIDATED | 3 | 7/7 passed on 97742a16, run 49064081012 |
| Full app/browser | P0 | VALIDATED | 2 | 134/134 journeys, 7 widths; no JS errors; image completeness separately unresolved |
| Actual photo delivery | P0 | VALIDATED | 3 | 112/140 decoded; 28 text-only, 4 NDTV URLs each rejected 14 times by Chromium |
| Compact reader and decoded reveal | P0 | VALIDATED | 3 | 7 widths, 112 visible decoded photos, 28 text-only, zero layout warnings |
| Performance and disclosure instrumentation | P1 | VALIDATED | 3 | 60 paired Main observations, 3 milestone pairs and 23 links at each of 390/1440 |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | Historical image loss | yes |
| ISS-002 | defect | P0 | IMPLEMENTED | Reader bypassed shared photo renderer | yes |
| ISS-003 | defect | P0 | IMPLEMENTED | Raw stages and repetitive evidence labels | yes |
| RISK-001 | risk | P0 | INVESTIGATING | Actual delivery and correct publisher attribution | yes |
| DEC-001 | decision | P0 | ACCEPTED | Separate presentation-only archive projection, no logic changes | yes |
| DEBT-001 | debt | P1 | DONE | New generated edition has 10/10 exact anchor image candidates | yes |
| ISS-004 | defect | P0 | VALIDATED | Browser rejects all 4 actual NDTV URLs (ORB); text-only fallback works; upstream cause unknown | yes |
| IMP-001 | improvement | P1 | DEFERRED | Shared header clipping on 320–360px; separate UI scope | no |
| RISK-002 | risk | P0 | INVESTIGATING | Same 2 suite failures; retention assertion independently contradicted by exact base data; catalog not reproduced | no |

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

## Stage 3 release-closure checkpoint — UI-11–15
- Production checkpoint 97742a164b8c0b9083dd4edb3a05623bd800f44d; report-only changes since then. Latest CI run 49064081012 repeats 7/7 media test passes (24ms), 3139 passed, 2 failed, 16 skipped. Same catalog cross-parent typed edge and retention assertion failures as stage 2. Pages and Netlify builds successful.
- Retention failure original-base data witness: base b95fc4a68ba3901ff714a52c5a3724f9efb44eca, original unchanged test/retention sources/policy/public/newsdata/insight_latest.json. 982 eligible source rows, older 1938b19a2e63e6ea published 2026-12-10T10:36:06Z, newer e90be04e120fe5a2 published 2026-12-12T22:25:00Z, difference 59.815h. Test sets clock 2026-12-12T10:36:06.001Z (older + 48h + 1ms), before newer publication. Original withinBoundedWindow requires publication <= clock; therefore expects a future row to remain. This independently reproduces the failed predicate, not an executed baseline Vitest suite. No test or production core edited. Catalog failure still unproven on base.
- Performance workflow 49064081006: five of six compiled-build shards complete and no observed failures in those shards. Shared baseline data, external/SW requests blocked; not a live publisher/network or 30-sample result. Mobile 390 three baseline startup times 784,988,655ms vs candidate off 788,1056,651ms; median 784→788ms (+0.5% rounded); mobile terminal Insight 473,519,875 vs 483,554,462ms (median 519→483). Desktop 1366 two paired samples only; 1366-r0 pending. Not enough for p95 or elimination of previous measured regression. All five raw comparison ZIPs uploaded to [NWv7 Drive](https://drive.google.com/drive/folders/1s5-YAH_fwxCnGEv_KqHBvmttTENpE4j0): [390-r0](https://drive.google.com/file/d/1o1j42HUCWeXOPngMMANksNi2cHsyUjYB/view), [390-r1](https://drive.google.com/file/d/1EccjeozzcY9-Beiz5GBmF1EOSyWjMmKw/view), [390-r2](https://drive.google.com/file/d/1KXcCOSJyAVKhE0pDVpmaYVo_ByHzaYRk/view), [1366-r1](https://drive.google.com/file/d/1Rc703ESEioYOWOgtq0nogXCeP2QCtJ-m/view), [1366-r2](https://drive.google.com/file/d/1nCAyVvidoug7-2JmvVMqwttaRi5s3QOV/view).
- UI-11 through UI-13 remain pending: actual Chromium job 150922199295 is running browser step; no uploaded artifact, logs unavailable until published. Local clone DNS failed. No claims of new photo count, NDTV delivery cause or screenshots. UI-14 partial, UI-15 partial (report, evidence custody and explicit unresolved issues). No unnecessary code/CI cycle initiated.
- Existing scheduled follow-up 6b1e17d121e4819199661e46914f4d1a confirmed active; next 2026-12-13 08:58:09 Asia/Muscat. Do not duplicate.
### Next five outstanding tasks (same release batch)
1. Read 140 actual photo observations, compare each failed URL/status/decode; correct only proven UI defect.
2. Inspect 7 viewport screenshots and confirm compact/absent image layout without partial painting.
3. Check original/cropped NDTV attempts and actual milestone/disclosure counts at 390 and 1440; retain exact article ownership.
4. Retrieve sixth performance shard; distinguish small controlled samples from 30-pair live requirement; independently reproduce catalog failure on base where possible.
5. Copy final browser artifact to Drive, update mission control, and request owner approval only when reporting accurate remaining limitations.
Status: PR draft/unmerged. Five tasks partially executed; no new production changes or merge.

## Stage 3 release-closure checkpoint — completed controlled performance
- All 6 comparison ZIPs inspected directly from run 49064081006. Sixth [1366-r0 evidence](https://drive.google.com/file/d/1MP94sLNZr9zZmpPsfX0_vl_Rqkz5P3SP/view) uploaded to NWv7 shared Drive. All six comparison-status files: complete-no-observed-failures, exitCode=0, missing/duplicate/unexpected arrays empty. 30 total sessions across baseline/off/summary/detailed/full, 330/330 navigations successful, 0 browser errors, 30/30 Insight terminal-content with 10 cards. 54/54 additional route/recovery checks in application-route-reconciliation.json. Median baseline vs candidate off: 390 startup 784.2355→787.9991ms; 1366 startup 233.0488→234.2919ms; 390 Insight terminal 518.9923→483.078ms; 1366 Insight terminal 817.4041→398.7541ms. Three paired samples per width; controlled shared archived data with external/SW blocked. Not proof of live parity or requested 30 paired samples per viewport.
- Seven direct artifact falsifiers: C1 6/6 complete statuses; C2 330/330 successful route navigations; C3 30/30 Insight content terminal state; C4 30/30 sessions have zero uncaught browser errors; C5 54/54 recovery/route checks; G1 no missing/duplicate/unexpected comparisons; G2 baseline and candidate both render 10 Insight cards in each session. These are controlled browser observations, not live image delivery checks.
- Actual Chromium reader, production reader/Main baseline, immutable rank replay steps in 49064081150 completed success. Job still executing semantic model replay, followed by artifact upload. No current photo measurements or screenshots available yet. Previous 8/10 mobile complete photo count belongs to earlier checkpoint. No claim of two NDTV fixes or disclosure count on current head.
- Catalog failure source review: unchanged base insightStoryRegistry.js requires current, eligible, nonexcluded edge witnesses and left witness membership among nonhidden sourceRows; original test only checks record keys, which include hidden/ineligible current members. This is a plausible mismatch, not proof of exact cause. Actual assertion target base source ID 1cf205aba7cef7d7 (Times of India) and present ref f8f6743600758d1a (Indian Express); exact pipeline witness flags not available in log. Do not edit production intelligence or loosen the test without executing baseline witness inspection.
- UI-14 controlled performance complete, live 30-pair comparison not yet verified. UI-11/12/13 browser step success, artifact-level review pending. UI-15 all 6 performance artifacts in Drive, final browser artifact pending. No production code changed since 97742a16; exact comparison confirms subsequent changes only this report. No new workflow initiated.
### Next five actions (same batch)
1. Retrieve 140 planned photo observations; compare response/decode and exact NDTV alternatives.
2. Inspect seven actual new viewport screenshots, including failed-image full-width text.
3. Reconcile source disclosure pairs at 390/1440 from the actual browser artifact; no story logic change.
4. Read actual Main baseline 30-sample output in replay; separately verify catalog witness flags on base if possible.
5. Copy actual browser ZIP to Drive and submit a single owner approval summary with limitations; no merge.
Status: draft/unmerged. Performance completed within controlled scope; browser screenshot artifact outstanding. Existing single scheduled follow-up confirmed active at 08:58 Muscat.

## Stage 3 final actual artifact inspection — UI-11–15
- Exact tested production commit 97742a164b8c0b9083dd4edb3a05623bd800f44d; final workflow [49064081150](https://github.com/reallakshman19/NWv-7/actions/runs/49064081150) success. [Artifact 16655392729](https://github.com/reallakshman19/NWv-7/actions/runs/49064081150/artifacts/16655392729), 52,155,344 bytes, copied to [Drive](https://drive.google.com/file/d/1A062SBncr292ji4de2Al3mTgyVExYEcl/view).
- Direct ZIP inspection: 135 PNGs; 134/134 journeys, 7 viewports, 140 photo observations. Each width: 8/10 decoded list and 8/10 decoded detail. 112/112 decoded natural dimensions >1, visible, no decode exceptions, exact manifest candidate URL and canonical publisher credit (www/known RSS tracking normalization only); 28/28 unavailable observations no visible photo. No photo-layout warning or uncaught JS errors. All 10 stories have media records. Inspected all 4 mobile and 3 desktop headline captures. Shared header clips 320–360px; deferred shared UI, no claim of flawless layout.
- NDTV stories index 3 and 5: both original and crop URLs rejected 14 times each by Chromium net::ERR_BLOCKED_BY_ORB, total 56 exact-target failures. All recorded image failures across browser sessions (190) were NDTV CDN ORB, including other route images; 158 HTTP 200 image responses. ORB cause at server not established, no bypass/proxy/invented photo. Existing source-faithful fallback confirmed. Text-only is functional and nonblocking.
- Actual disclosures in both 390 and 1440: 3 milestone pairs, 6 original source links and 23 relationship links; zero extra publication requests on all 70 story expansions. No Insight/legacy requests at Main startup across 7 widths. Warm Insight navigation p95 167ms mobile and 239ms desktop.
- Production Main replay (same archived data, fresh browser contexts; baseline 0ffd19cb694ff4be1f3921b9289f049c7cc2235f): 30 baseline + 30 candidate runs each width, 60 paired observations total. 390 shell p95 959→929ms, content 1024→1056ms (+3.1%), ranking 1203→1192ms; 1440 shell 1010→988ms, content 1187→1233ms (+3.8%), ranking 1281→1314ms. Ranking order parity true both widths. Not a live-network guarantee or proof of zero regression. Controlled performance 6/6 remains as reported.
- Seven actual artifact falsifiers: C1 112/112 decoded candidate URL matches; C2 112/112 canonical credit matches; C3 112/112 visible with valid dimensions and no decode error; C4 28/28 missing-photo cases no visible image (no invented replacement); C5 all 3 pairs/6 source links/23 relationships opened on both widths; G1 134/134 journeys, zero uncaught errors; G2 Main order parity both widths, zero startup Insight or expansion requests. All seven passed within tested scope.
- Full unit suite still 3139 passed, 2 failed, 16 skipped; 7/7 media tests passed. Retention fixture contradiction established from base source data; separate catalog cause unproven. No full base execution, no core changes. UI-11/12/14/15 verified within stated scope; UI-13 diagnosed, publisher recovery unavailable in actual replay. No further speculative implementation recommended.
### Next five actions (separate follow-up / owner decision)
1. Owner review actual screenshots and decide PR300 approval; no automatic merge.
2. If approved, verify exact HEAD and deploy via existing pipeline; inspect 10 list/detail stories in production.
3. Separately reconcile 2 full-suite failures on pinned base without weakening assertions.
4. Correct shared-header clipping at 320/360/390 in a separate scoped task.
5. Re-evaluate the 2 unavailable NDTV article images only when authentic usable publisher candidates exist; no new acquisition system or proxy.
Status: draft/unmerged, presentation coding and actual replay complete; external image failures and unrelated-suite findings disclosed. No new production changes.