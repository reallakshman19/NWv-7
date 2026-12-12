# PR296 workreport — NWv7 Insight five-day R02

## 0. PR Mission Control
| Field | Current state |
|---|---|
| Mission | INS-5D01–05: current Top50 to up to Top10 multi-angle, five-day continuity, simplified reader |
| Source | [Original Owner R02 roadmap](https://docs.google.com/document/d/12YmClfBqI98ZGHtAdesIj2HyfiI4VYEwUD7J09Xo2ks/edit) |
| PR | [#296 draft](https://github.com/reallakshman19/NWv-7/pull/296) |
| Branch | feat/insight-five-day-r02 |
| Base | 11a0b7f00b044dc98bfbe821d1c2195b2fb8bc33 |
| Tested production HEAD | 3e0d0113dc340d140110360c5f13a11b5a310769 (corrective candidate; focused/replay steps completed, browser/CI in progress at snapshot) |
| Current HEAD | Documentation-only follow-on to tested production HEAD; resolve branch ref for exact document commit |
| PR status | OPEN DRAFT; NOT MERGED |
| Current stage | Stage 3 author validation and IR handover |
| Last completed stage | Stage 2 implementation and PR creation; first candidate and revised production candidate tested |
| Engineering status | PARTIAL: confirmed duplicate corrected on first R03 candidate; overall recall and historical overlap incomplete |
| Exact next action | Inspect final corrective browser/publisher output; freeze cold Stage 1 return; address remaining recall and historical matching |

Handover in 60 seconds: current R03 production 3e0d0113; no merge. First candidate 6abe451c fixed confirmed early duplicate (2 to 1); direct recall unchanged 40.625%, graph 9/22. Five real editions 88 ranks, no selected true cross-day ranked overlap. Native publisher dropped oversized registry; General Settings was incorrectly under Weather. Corrective candidate implements dictionary wire, bounded decode, budget-aware preservation, General Settings persistence and coalesced succession stages. Focused, pinned, five-day and publisher replay steps complete; inspect raw final receipts. Stage 1/2/concept updated; independent review pending.

## 1. Mission and Engineering Intent
Current rank order is authoritative; archive supplies source-grounded angles and developments, not a second significance ranking. Preserve original clocks and source links; unknown coverage remains unknown. Existing GitHub publication and registry; no database or paid API, no mocks, no extra release gates, configurable reader options via Settings. Explicit non-goals: redesign Top Stories ranking, force fill 10 cards, silently reconstruct user/device ranks. Existing large SettingsPage only integration change; new modules modular. Basic hygiene initialized before edits without separate confirmation to honor direct proceed. No merge.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| INS-5D01 120h custody | P0 | IMPLEMENTED | 3 | R03 88 positions; 4/5 buckets; compact publication replay completed, exact bytes pending log |
| INS-5D02 association | P0 | IN_PROGRESS | 3 | early duplicate corrected; 26 TP/38 FN; graph 9/22, no true historic selected overlap |
| INS-5D03 temporal angles | P0 | IMPLEMENTED | 3 | 300 source clauses, 15/15 existing development controls (2 positives); independent accuracy unknown |
| INS-5D04 reader | P1 | IMPLEMENTED | 3 | first candidate 15/15 existing journeys; Settings 0/3; moved to General and expanded test |
| INS-5D05 replay | P1 | IMPLEMENTED | 3 | five integrated editions, pinned replay, corrective publisher step complete; final browser and CI pending |
| Onboard IR | P1 | DONE | 3 | prompts and concept saved; actual reviewer not dispatched/no frozen return |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| DEC-001 | decision | P0 | DONE | separate history from active retention | yes |
| DEC-002 | decision | P0 | DONE | observed ranks vs explicitly labelled snapshot-reference ranks; profile compatibility | yes |
| ISS-001 | defect | P0 | INVESTIGATING | direct recall 26/64, thread graph 9/22; typed 0/22 | yes |
| ISS-002 | defect | P0 | VALIDATED | first R03 candidate early semantic duplicate 2→1; final coalescing candidate replay completed | yes |
| IMP-001 | improvement | P0 | IN_PROGRESS | scoped succession witness integrated; no positive selected cross-day overlap | yes |
| RISK-001 | risk | P1 | INVESTIGATING | only 4 buckets in final replay because source times irregular; missing edition honest | yes |
| RISK-002 | risk | P1 | IN_PROGRESS | publisher budget and Settings defects corrective implementation; final exact output pending | yes |
| RISK-003 | risk | P0 | ACCEPTED | author tests not independent; no actual cold reviewer yet | yes |

## 4. Executed evidence
### R03 continuation (12 Dec 2026)
First candidate 6abe451c8e7802b9fdb039b95b3e8ed035789243 [run](https://github.com/reallakshman19/NWv-7/actions/runs/48928866745): 51/51 focused, 21/21 pinned, 15/15 existing browser, 0/3 Settings, 15/15 existing development controls (2 positives), 300 clauses/139 reports (63 specific,51 generic,186 unscoped; ranked specific65, compound2). Final registry 1356/856 retained/1411 archived sources, 88 rank positions. First native publisher 1,223,143 bytes, registry omitted. No cross-day positive selected overlap; two early semantic matches are same-day. Corrective candidate [run](https://github.com/reallakshman19/NWv-7/actions/runs/48929779043) job 150488924667 focused/pinned/five-day/native publisher/annotated steps completed successfully at snapshot; final raw logs/browser/CI pending. [CI](https://github.com/reallakshman19/NWv-7/actions/runs/48929779066). F1 actual succession with stages separate; F2 unrelated profile/congratulation; F3 historical original witness; F4 old/future; F5 source-local and repeated reports; G1 ranked peer highest original rank, no unrelated; G2 current bucket zero no rank synthesis. See new evidence JSON. No independent reviewer receipt. 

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
1. R04-01 resolve 38 missed direct and 13 graph pairs; ≥120 independently labelled pairs; scoped occurrence evidence over broad fuzzy similarity.
2. R04-02 true cross-day witness on ≥150 current candidate observations across 5 real editions; explicit unknown over fabricated history.
3. R04-03 independent 300 clauses, 15 developments, 20 stories; ≥90% precision, ≥80% recall target; distinct semantic dimension over stage counting.
4. R04-04 18 journeys, General Settings reload/focus, light/dark and responsive; single reader over extra controls.
5. R04-05 five native producer editions, 120h expiry, legacy/malformed wire, interrupted publishing, payload/latency; compact existing publication over new storage.

## Status
IN_PROGRESS; draft not merged; independent labels and true historical match pending. Latest exact run snapshot partial; no overall pass inferred.
