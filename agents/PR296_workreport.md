# PR296 workreport — NWv7 Insight five-day R02

## 0. PR Mission Control
| Field | Current state |
|---|---|
| Mission | INS-5D01–05: current Top50 to up to Top10 multi-angle, five-day continuity, simplified reader |
| Source | [Original Owner R02 roadmap](https://docs.google.com/document/d/12YmClfBqI98ZGHtAdesIj2HyfiI4VYEwUD7J09Xo2ks/edit) |
| PR | [#296 draft](https://github.com/reallakshman19/NWv-7/pull/296) |
| Branch | feat/insight-five-day-r02 |
| Base | 11a0b7f00b044dc98bfbe821d1c2195b2fb8bc33 |
| Tested production HEAD | 4d9c533ccb5d179fa8c59c49b78854f0d18be509 R05 final corrected |
| Current HEAD | Documentation-only follow-on to 4d9c533ccb5d179fa8c59c49b78854f0d18be509; resolve exact ref |
| PR status | OPEN DRAFT; NOT MERGED |
| Current stage | Stage 3 author validation and IR handover |
| Last completed stage | Stage 2 implementation and PR creation; first candidate and revised production candidate tested |
| Engineering status | PARTIAL: publication 5/5 retained, direct recall 42.19%, true cross-day ranked overlap 0 |
| Exact next action | R06 indexed archived source retrieval and remaining 37 direct/13 graph misses |

Handover in 60 seconds: R05 final corrected 65/65 focused, 18/18 browser, 5/5 serialized registries. Rejected artificial recall gain; direct recall 42.19%, zero selected archived source reports or prior-day rank overlaps. Next indexed archive retrieval independent of parent lead. No merge; IR docs updated.

## 1. Mission and Engineering Intent
Current rank order is authoritative; archive supplies source-grounded angles and developments, not a second significance ranking. Preserve original clocks and source links; unknown coverage remains unknown. Existing GitHub publication and registry; no database or paid API, no mocks, no extra release gates, configurable reader options via Settings. Explicit non-goals: redesign Top Stories ranking, force fill 10 cards, silently reconstruct user/device ranks. Existing large SettingsPage only integration change; new modules modular. Basic hygiene initialized before edits without separate confirmation to honor direct proceed. No merge.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| INS-5D01 120h custody | P0 | VALIDATED | 3 | R04 5/5 serialized registries under 3MB, 88 ranked positions, all ranked URL matches kept; 2 active trims |
| INS-5D02 association | P0 | IN_PROGRESS | 3 | R04 27 TP/37 FN, graph 9/22, cross-day overlap 0; R05 source order candidate |
| INS-5D03 temporal angles | P0 | IMPLEMENTED | 3 | 300 balanced clauses, 144 reports, 54 extracted angles; 15/15 existing controls; independent accuracy unknown |
| INS-5D04 reader | P1 | VALIDATED | 3 | R04 18/18, 3/3 Settings, zero errors |
| INS-5D05 replay | P1 | VALIDATED | 3 | R04 five integrated serialized editions, CI success, 21 pinned tests; R05 final receipts pending |
| Onboard IR | P1 | DONE | 3 | prompts and concept saved; actual reviewer not dispatched/no frozen return |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| DEC-001 | decision | P0 | DONE | separate history from active retention | yes |
| DEC-002 | decision | P0 | DONE | observed ranks vs explicitly labelled snapshot-reference ranks; profile compatibility | yes |
| ISS-001 | defect | P0 | INVESTIGATING | R04 direct recall 27/64, thread graph 9/22, typed 0/22 | yes |
| ISS-002 | defect | P0 | VALIDATED | first R03 candidate early semantic duplicate 2→1; final coalescing candidate replay completed | yes |
| IMP-001 | improvement | P0 | IN_PROGRESS | scoped succession witness integrated; no positive selected cross-day overlap | yes |
| RISK-001 | risk | P1 | INVESTIGATING | only 4 buckets in final replay because source times irregular; missing edition honest | yes |
| RISK-002 | risk | P1 | VALIDATED | registry retained 5/5; active and retired record trimming quantified | yes |
| RISK-003 | risk | P0 | ACCEPTED | author tests not independent; no actual cold reviewer yet | yes |

## 4. Executed evidence

FINAL VERIFIED R05 CORRECTION — 4d9c533ccb5d179fa8c59c49b78854f0d18be509
Raw job 150511242022 run 48936581448: 65/65 focused, including 7 new F1–F5/G1–G2 and intact old R20 F2; 21/21 pinned, five-day integrated and annotated replay passed, native publisher and build passed, 18/18 Chromium, settings 3/3, zero errors. CI lint/unit/build passed; separate weather acceptance in progress at final observation. Five emitted registries retained 5/5, bytes 2484720/2999211/2999899/2999049/2999560; wire records 859/1089/992/977/946; active retained 859/875/977/958/855 of 859/875/1025/1019/855; ranked URL matches retained 13/27/46/45/67 of same. Final in-memory registry 1287, retained 830, archived sources 1327; ideal 1355. 88 actual historical rank-reference positions, 4/5 rolling buckets at final clock; selected 1/1/3/1/4, all selected daysRanked=1; zero admitted historical reports or true cross-day ranked overlap. Native publisher 2913529 bytes, 972 records, 844 active, 1000 native stories. Source labels TP27 FP0 FN37 TN93; recall 42.1875%, graph 9/22, typed 0/22. No valid gain over R04; rejected 46.875% not accepted. 300 clauses/144 reports/54 angles, 0 independent labels. Existing controls 15/15, 2 positive. Next R06 priority: indexed historical source retrieval independent of current parent lead, real cross-day rank vs source evidence; 37 direct and 13 graph misses. No merge. One continuation scheduled at 10:32 Muscat.

### R05 rejected direct inference and correction
R05 first candidate 352fd67475f5cf8acf41502f653ecb42a0bf0857 REJECTED as an occurrence-identity improvement: raw job 150510286370 (run 48936285977) 64/65 focused; existing R20 F2 "related document disclosure does not assert identical court order" failed; outer workflow green due advisory continue-on-error. Apparent TP30/64, recall 46.875%, not accepted. Native/pinned/integrated/browser all completed, 18/18 browser, 5/5 publication registries, 0 true prior ranked overlaps, 0 historical supporting reports admitted among selected. Prior full CI cancelled by corrective commit. Correction 4d9c533ccb5d179fa8c59c49b78854f0d18be509: disclosure scope is a continuing thread, not direct same-order identity; source-verified reader relation within 24h, old F2 preserved. Run https://github.com/reallakshman19/NWv-7/actions/runs/48936581448, job 150511242022; CI https://github.com/reallakshman19/NWv-7/actions/runs/48936581375. At latest observation focused, pinned, integrated, native, labelled replay and build steps completed; raw logs not yet available, browser and full CI in progress. No final pass or recall claimed. R04 last completely verified. Scheduler created for next task 10:32 Muscat; no merge.


### R04 verified / R05 candidate
R04 verified 28a649441ce57be2750de6acc9744acc3fc031d3, [ranked run](https://github.com/reallakshman19/NWv-7/actions/runs/48930914399) and [CI](https://github.com/reallakshman19/NWv-7/actions/runs/48930914361): 58/58 focused, 21/21 pinned, 18/18 browser, 3/3 settings, zero page errors, CI success including weather acceptance. Five sequential serialized publications 5/5 retain registry (859/1089/993/977/946 records); all ranked-URL matched records retained 13/27/46/45/67. Active trims on Dec9 (47) and Dec10 (61); never hide trimming. Native publisher 2,913,281 bytes, 972 records, 1000 original stories. Direct TP27 FP0 FN37 TN93; recall 42.1875% from 40.625%, thread graph 9/22. Five dated editions 88 reference rank positions, zero cross-day selected matches, no independent accuracy claim. 300 balanced clauses/144 source reports/54 extracted angles, 0 independent labels. 15 existing development controls passed (2 positive). R05 candidate 352fd67475f5cf8acf41502f653ecb42a0bf0857 adds explicit authority/beneficiary/disclosure identity, verifies linked historical source against current anchor, preserves member source observations, logs missed pair reasons and historical-report counts. [R05 run](https://github.com/reallakshman19/NWv-7/actions/runs/48936285977) focused/pinned/five-day/native/annotated steps succeeded at observation; full final browser/CI and exact logs pending. Seven R05 source controls use original Dec9 publication. No merge.


### R03 continuation (12 Dec 2026)
First candidate 6abe451c8e7802b9fdb039b95b3e8ed035789243 [run](https://github.com/reallakshman19/NWv-7/actions/runs/48928866745): 51/51 focused, 21/21 pinned, 15/15 existing browser, 0/3 Settings, 15/15 existing development controls (2 positives), 300 clauses/139 reports (63 specific,51 generic,186 unscoped; ranked specific65, compound2). Final registry 1356/856 retained/1411 archived sources, 88 rank positions. First native publisher 1,223,143 bytes, registry omitted. No cross-day positive selected overlap; two early semantic matches are same-day. Corrective candidate [run](https://github.com/reallakshman19/NWv-7/actions/runs/48929779043) job 150488924667 focused/pinned/five-day/native publisher/annotated steps completed successfully at snapshot; final logs retrieved; see final receipt below. [CI](https://github.com/reallakshman19/NWv-7/actions/runs/48929779066). F1 actual succession with stages separate; F2 unrelated profile/congratulation; F3 historical original witness; F4 old/future; F5 source-local and repeated reports; G1 ranked peer highest original rank, no unrelated; G2 current bucket zero no rank synthesis. See new evidence JSON. No independent reviewer receipt. 

### Final corrective receipt
Final corrective candidate 3e0d0113dc340d140110360c5f13a11b5a310769: 51/51 focused tests (F1–F5, G1–G2), 21/21 pinned, five-day and annotated replay passed, 18/18 Chromium journeys (6 each at 390/1024/1440), Settings 3/3, zero page errors. CI lint/unit/build passed; unrelated weather acceptance in progress at observation. Native publisher 2,903,685 bytes, registry wire 1,680,525 vs uncompressed 3,382,122 bytes (50.3% reduction); 973 registry records, 845 active, zero trimmed, 1000 native stories. Five-edition publication bytes 2484260/2999073/1246062/1241682/2999716; registry wire records 859/1068/0/0/935; trimmed 0/307/1525/1520/421. Registry omitted on Dec9 and early Dec10, so persistence on 3/5 editions only; fallback retains native publication. Five-day replay 300 clauses from 139 source reports, 48 extracted angles, 0 independent labels. Development existing controls 15/15 (2 positives). Browser selection 1/1/4, early 2 genuine displayed dimensions. Direct recall 40.625% (26/64), graph 9/22, typed 0/22 unchanged; no positive true selected cross-day overlap. Integrated replay durations 3140/3521/3068/2875/3146 ms, 15.750s total versus first R03 8.444s, including new encoding/roundtrip work; not pure runtime latency. No independent receipt. Draft not merged.

### R02 historical evidence
[Ranked run 48925989836](https://github.com/reallakshman19/NWv-7/actions/runs/48925989836), job 150476479189, successful individually verified steps. Focused 44/44 includes five critical and two general new tests; pinned 21/21; five-day 1/1; annotated 1/1; build and 15/15 Chromium (390,1024,1440), 0 page errors. [CI run](https://github.com/reallakshman19/NWv-7/actions/runs/48925989881) lint/unit/build passed, unrelated weather browser last seen in progress. D: inaccessible; actual Linux Chromium. 
Five-day rank reference counts 15/14/22/15/22 = 88. Buckets 1/2/2/3/4. Exact ranked URL overlap zero throughout. Final registry 1131 records, 792 retained, 1151 archived observations. Duration 5.406 s summed five replay compute times. Selected stories 2/1/4 = 7/30 capacity, same as baseline; semantic duplicate means distinct-story yield lower in early edition. Direct precision 26/26=100% on existing observed labels; recall 26/64=40.625%. Not independent. No actual five-day end-to-end story accuracy claim.
F1 current rank boundary/order; F2 repeated publisher/claim; F3 related-only/transitive witness; F4 source contribution retention; F5 rolling expiry/missing buckets; G1 shared Main authority invariance; G2 UI list controls absent and real reader journeys. All seven added checks passed; semantic duplicate is surviving error and limits F5 uniqueness/identity claim. Full independent negative controls pending.
 
## 5. IR package
- Stage 1 COLD: https://docs.google.com/document/d/1ZIMoi5-yaRpSdHp0ulf9L4am6YsDQfK5YxvuwmzvX3Q/edit
- Stage 2 WITHHOLD until Stage 1: https://docs.google.com/document/d/1uENb1AH9N8cQMUHH9i2K3vbKAsHpL6VoGXWgnv9ghHs/edit
- Updated concept note R03: https://docs.google.com/document/d/1xNs6AFpQhK_OR6et3C5E5aOPZizbngGMEUS-oqF-U7w/edit
- Original roadmap R02: https://docs.google.com/document/d/12YmClfBqI98ZGHtAdesIj2HyfiI4VYEwUD7J09Xo2ks/edit
No reviewer named or receipt; do not claim independence. Stage 1 only original baseline/input and owner intent; do not open this report until Stage 1 frozen. Source bytes public GitHub exact commits; reader must verify actual receipt.

## 6. Next five production tasks — reconciled
1. R06-01: index original historical source observations for up to 50 current anchors across five dates; verify genuinely witnessed prior report contribution independent of current parent lead. Prefer scoped indexed lookup over scan or parent-only linkage.
2. R06-02: classify 37 prior verified direct misses and 13 graph misses, especially retrieval and complete-link contradictions, and measure ≥120 independent labels; no weaker global similarity.
3. R06-03: preserve 5/5 serialized publications, all ranked-related records feasible within 3 MB, inspect active trims and 120-hour expiry. No new storage.
4. R06-04: 300 balanced clauses, 15 developments, 20 stories independently reviewed, distinguish historical supporting reports vs past rank and material stage; no forced positives.
5. R06-05: 18 reader journeys, same-edition width comparison, producer and refresh recovery, native publication and payload; existing single reader.

## Status
IN_PROGRESS. R05 correction validated; historical intelligence and semantic recall incomplete. Independent review outstanding, no merge.
