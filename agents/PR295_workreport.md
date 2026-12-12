# Insight — PR 295 — Top 50 authority, Top 10 multi-angle stories

## 0. PR Mission Control
| Item | Value |
|---|---|
| Mission | Top 10 genuine multi-angle stories exclusively from Top Stories ranks 1–50 |
| Source | Owner revised concept 2026-12-11; no Top Stories core changes |
| PR | [#295](https://github.com/reallakshman19/NWv-7/pull/295) |
| Branch | feat/insight-top50-top10-authority |
| Base | 8fde60c6016b2675e7a25a4cffe5702cca97c40e |
| Production checkpoint | e02c8ccbc5ebe3731fbf6946a449e6929fe7a8a9; follow-up integration corrections in this commit |
| PR status | Draft / open / unmerged |
| Current stage | 2 — integrated candidate, targeted real-data validation |
| Last completed | Source integration and reader scope |
| Engineering status | IMPLEMENTED, NOT VALIDATED |
| Exact next action | Run real-data falsifiers; inspect actual selected count and misses, then browser walk and reconcile V1.1a #9 |

### Handover in 60 seconds
The existing Main ranking evaluation remains intact; derive the expanded authority with its existing scored candidates and slot selector. Reuse retained source rows in Insight acquisition, exact URL and resolved lineage matching, source-local angle evidence and directly witnessed occurrence/thread links. Only selected parents appear in ranked reader; explicit related reading stays inside a selected story. No ranking core or Main UI edits. Highest risk: actual cross-feed identity and semantic angle recall, plus timing of shared edition and Insight refresh. The replay test is authored, not yet executed in this environment. GitHub DNS unavailable in local container. Do not merge without Owner approval.

## 1. Mission and Engineering Intent
Maintain one authority for news significance; allow broader historical source acquisition only as evidence for admitted parent stories. Preserve current NWv-7 presentation, existing Top Stories core policy/weights and Main output. Up to 50 eligible parent candidates; up to 10 qualified unique selected stories, no artificial fill. Order by existing Top Stories selection position, not a new score. Count source-grounded editorial distinctions, not publisher count, format or repetition. Use existing retention, chronology, claim transitions, and directly witnessed links. Persist only compact authority and fingerprint, not raw preferences. No new deployment or qualification gate.

## 2. Mission Status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| R01 shared rank authority | P0 | IMPLEMENTED | 2 | existing rank scores, second existing slot selection; worker/cooperative/node paths |
| R02 occurrence identity | P0 | IMPLEMENTED | 2 | exact report URL and resolved lineage; direct witnesses, no fuzzy match |
| R03 genuine multi-angle selection | P0 | IMPLEMENTED | 2 | distinct source-local evidence; max ten; no filler |
| R04 historical continuity | P0 | IMPLEMENTED | 2 | existing source slots, qualified thread links, existing reported change extraction |
| R05 integration | P1 | IN_PROGRESS | 2 | NWv-7 reader wired; V1.1a #9 dependency reconciliation / browser evidence pending |
| Independent corpus 120 pairs / 300 clauses / 15 developments | P0 | NOT_STARTED | 3 | targeted replay authored; annotations not yet executed |
| Browser matrix | P1 | NOT_STARTED | 3 | Chromium and two-host walkthrough pending |

## 3. Engineering Item Register
| ID | Type | Severity | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | Defect | P0 | IMPLEMENTED | Insight ranked independently | Yes |
| ISS-002 | Defect | P0 | IMPLEMENTED | Average angle count permitted single-angle selection | Yes |
| DEC-001 | Decision | P0 | ACCEPTED | Preserve core, weights, Main selection; reuse existing slot selector | Yes |
| DEC-002 | Decision | P0 | ACCEPTED | Top Stories selected order among eligible multi-angle stories; no forced fill | Yes |
| DEC-003 | Decision | P0 | ACCEPTED | Exact URL / engine lineage and direct story witness; unrelated context not eligibility | Yes |
| RISK-001 | Risk | P0 | INVESTIGATING | Cross-feed URL match and angle recall in actual data | Yes |
| RISK-002 | Risk | P0 | INVESTIGATING | Authority freshness, source failures, stale cache and direct route | Yes |
| RISK-003 | Risk | P1 | INVESTIGATING | Strict generic-label exclusion can reduce recall; measure rather than fabricate | Yes |
| RISK-004 | Risk | P1 | INVESTIGATING | Additional ranked evidence on cached live historical slots; measure actual refresh | Yes |
| RISK-005 | Risk | P0 | INVESTIGATING | V1.1a #9 semantic modules/config version reconciliation | Yes |

## 4. Falsifiers
Authored executable real-source replay: src/services/insightRankedSelection.cert.test.js. F1 rank 51; F2 single-angle; F3 duplicated reports; F4 unrelated identity; F5 no filler; G1 immutable Main ranking/prefix; G2 source custody and compact authority replay. Real sections_latest and insight_latest publication data; original 2026-12-11 archived source cases. No mock production code. Source audit confirmed 0 core Top Stories files and 0 Main reader/view-model changes at checkpoint. Runtime results pending.

## 5. Next five tasks
1. Execute seven falsifiers and quantify rank population/matches/selected/false exclusions.
2. Replay 120 independent identity pairs against ranked source anchor mapping.
3. Annotate 300 real clauses and improve angle discrimination in existing engine.
4. Inspect 15 real temporal developments in five domains; preserve occurrence/claim attribution.
5. Reconcile V1.1a #9 dependencies and perform 30 Chromium walkthroughs across two hosts and three screen widths.

Original roadmap: https://docs.google.com/document/d/1biMRtUSr0KtsZkJ_Mu3a-_svp2bZj1p1/edit


## Shared Top50 integration — lint correction
- NWv-7 run 48838722014 failed at smoke lint (two unused destructured evidence bindings in insightRankedEvidence.js); corrected with existing underscore naming convention. No computation or ranker changes.
- Seven targeted falsifiers remain pending execution; no runtime pass claimed. 60 earlier smoke tests passed before lint.
- V1.1a transferred 37 files with exact blob parity before this identical correction. No merge. Next: native CI and real replay.

## R06–R10 checkpoint — 11 December 2026
- Previous candidate d0c7691a: CI 48839709163 success; 3060 unit tests and all 7 ranked falsifiers passed. Previous replay 271 input reports, 9 ranks, 1 selected, 0 unmatched. This is NOT editorial accuracy.
- ISS-R06: replay omitted acquisition section labels; maxPerSection=9 applied to the entire pool. Corrected replay section metadata, retaining untouched production ranker and selection policy.
- ISS-R07: direct in-parent thread witnesses were missed; now reuse direct report references only. Qualified retained historical sources can supplement current angle evidence with expiry and separate occurrence custody.
- ISS-R08: compact reader excerpt limit constrained curation; now inspect full existing source-linked evidence and existing reported context roles. No new generic NLP engine. Repeated labels and comparable claims still deduplicated.
- R09: original source observations, not inferred event times; historic evidence cannot create a synthetic correction or transition. Current changes retain existing engine.
- R10: actual compiled Chromium workflow for three widths × five journeys, advisory only. Two hosts planned. Existing 180+30 labelled pairs and 15 annotated developments replay reused. Seven additional witness falsifiers added. Independent 300 clause semantic annotation remains outstanding; no accuracy claim. Candidate runtime results pending. No merge.

- Additional correction: list rank now follows shared authority even when chronological or coverage sorting ties; history timeline is explicitly labelled; removed unused import. Added 300-clause source-custody stress sample (not a new manual gold annotation).

## R07 production source pool correction
Corrected replay 0063b41e: 271 source reports, 25 admitted, 21 selected by unchanged rank policy, 21 retained ranked reports, 814 Insight events, 1 qualifying parent, 0 unmatched. 14/14 falsifiers and 15/15 actual compiled Chromium journeys passed. Remaining issue: only ranked reports were passed to Insight, contrary to the requirement that ranking restrict parents, not evidence. Collect the existing complete eligible source population (including source rows outside the Top 50) once per shared Sections edition, reuse original dates, retention and source URLs; omit supplemental population from compact cache. It supplies evidence only, never another parent authority or score. New real replay pending; do not claim improvement until measured. No merge.

## R11–R15 production checkpoint
Baseline a766f64d: all NWv-7 CI green; 21 ranked candidates, 228 supporting reports, 997 events, one selected, 19/21 with a single report, 20% specific clause coverage (60/300). Sections/Insight snapshot observation clocks differ by ~14.5 hours. Static Sections fallback previously replaced still-retained Insight historical evidence; now merge the already acquired historical publication with current Sections by original URL and publication slot, preserving registry. Preserve actual intra-parent thread witnesses through existing event transport rather than losing them after clustering; do not create a self navigation link or merge distinct occurrences. Existing editorial frame policy expanded for scoped legislation, consultation, implementation obligations, legal proceedings, weather warning and attributed dispute; independently expressed source clauses are analysed without dropping attribution/modality. Existing stage comparisons can use transported direct witness. Log actual typed metrics on existing 180+30 source-labelled pairs and rerun 300-clause source-custody sample. 15 annotated development controls already exist; new independent five-domain gold labels are still needed. No ranking core or Main UI changes. Candidate proof pending; no merge.

- Added 7 actual publication/transport falsifiers in insightRankedContinuity.cert.test.js. Synthetic topology of edges is a test mutation of original report rows, not a claim that the original reports were related. No manufactured production source. New candidate execution pending.

## R15 integrated regression correction
Candidate 2bcb9385 targeted 23/23, labelled replay and 15/15 Chromium journeys passed; full CI 48846348591 exposed 1 failure in existing cross-parent registry contract (3075 passed, 14 skipped). Fix: keep relatedOccurrences strictly cross-parent and carry original internalThreadWitnesses separately through core result, retention, cache/worker spread and catalog. Existing test unchanged; rerun pending. No merge. Reviewer pack uses exact historical tested head and must reconcile this successor delta.

## R16–R20 checkpoint (12 Dec 2026)
Previous a1cb912b full CI and advisory replay green. Actual artifact 16556972840: 52 first divergences reviewed; 18 insufficient thread, 10 thread-only, 8 uncertain, 5 scoped-only, 5 unretrieved, 4 same pair rejected at group admission, 2 compound scope. Source label custody issue: mutable snapshots can reuse source IDs with changed headlines; pinned R18 excerpts show same ID 6f84f7a36de64a7e is a different report in the current replay. Keep legacy labels/metrics, add explicit pinned-source drift output; no silent oracle rescoring. R17: neutral trailing wire attribution is an additional association-only exact-headline key, not hard dedup or source wording normalization. Reuse existing scoped reference policy for tribunal document disclosure and venue-qualified suspension thread links. R18: independent clauses before full-sentence labels; explicit legislative reaction antecedent; retain attribution and scope. R19: exact witnessed cross-occurrence filing/stance comparison, preserving ordered source clocks. No global threshold or Top Stories core changes. New targeted test and 15 development-control replay pending execution. 120 new independent identity pairs and 300 gold semantic annotations still pending independent review. No merge.

## R20 correction from integrated falsifiers
9e4a100e full CI 48915573575: 3081 passed, 2 failed (legal named-party scope and explicit legislative first clause), 14 skipped. Fixed greedy party capture (Jane Street counterparty vs Jane Street) by choosing the earliest grammatical object boundary, and recovered explicit chamber/adoption/bill clause even when generic grammar cannot parse it. Same tests unchanged. Prior candidate not declared validated. Re-run exact successor.

## R21–R25 — 12 Dec 2026
Prior c4d16637 CI 48916056852 green, 30/30 focused checks, 15/15 legacy temporal controls, 26/64 direct matches, 9/22 thread witnesses. New publication zero of 22 selected despite all anchors matched, 3/15 browser journeys. RCA: sparse independent report scope and specific source-local semantic extraction, not ranking or missing parent IDs. Implement existing editorial-frame extension for explicitly scoped decision/impact/demand/response/negotiation/legal/health dimensions; typed same-source context passages without promotion of generic topical matches. Reject nested duplicate evidence and repeated semantic families. Add named-place bilateral holiday proposal thread reference (thread only), retain original clocks and no scope-less grouping. Immutable three-edition manifest pins source commit and Git blob hash, shared across hosts; three archived labelled source files also pinned. Real compiled browser consumes original pinned JSON as static test assets and explicitly records not-exercised empty-detail journeys, never a pass. Seven contributor real-source falsifiers authored; 120 independent pairs, 300 independent clause annotations, 15 positive developments across five domains remain IR tasks. No change to Main UI or Top Stories core. No merge. Candidate validation pending.

### R25 observed validation and corrections
40131f82 initial run: native latest matched 22/22 parents and selected 3 genuine candidate stories (prior same late input selected zero), 36/37 focused checks, full unit 3089 passed / 1 failed / 14 skipped. Public-health control exposed precedence of warning over an explicitly reported prevention measure. Prioritize scoped prevention when source actually states measures; bare warning remains warning. Pinned early 2/15 selected (suspected duplicate political transition, retained open), mid 1/21, 14/14 pinned tests; early and mid browser 10/10. Late and labelled archive materialization failed on git shallow metadata conflict: isolate each commit's shallow repository and retry exact fetch, preserve hash check; no fallback to moving data. Third edition and immutable labelled replay not confirmed on first run. Successor validation pending; no test weakened and no merge.
