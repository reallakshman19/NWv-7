# LSIE workreport
## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Living Story Intelligence; issue memory, knowledge transitions, historical ranks; no Main workload |
| Source | Owner RCA and concept request, 2026-12-12 |
| PR / branch | #298 (draft) / feat/insight-living-story-engine |
| Base | c6ea16eac2745b276062160b6b84e0e01bbc126e |
| PR status | OPEN / DRAFT / unmerged |
| Current HEAD (production code and replay) | b7b7cf7026c81d6483f697bb31fa6450b443dfcf |
| Current stage | 5: R04 production increment, integrated replay pending |
| Last completed stage | 4: R03 actual archive and Chromium replay |
| Engineering status | IN_PROGRESS |
| Exact next action | Reconcile R04 integrated graph and model replay; resolve two standalone multi-event controls; continue R05 |

Handover in 60 seconds: R03 recovered all 240 historical ranked source anchors, 10 multi-day stories; same-thread recall unchanged and 1 reported material difference. R04 adds parser-independent episode witness, extractive first contribution, three-model advisory replay, explicit reader recovery and removes rolling reader direct Main news subscription. Standalone 210-pair replay 9/26 thread witnesses, two distinct-occurrence controls remain; integrated and independent accuracy pending. Highest risk: over-association and weak material novelty. Next: inspect R04 replay and refine issue/occurrence boundaries. No merge.
## 1. Mission and Engineering Intent
Reader sees what changed and why, not related headline labels. Preserve original evidence, timestamps, rank provenance, source uncertainty, no paid APIs, GitHub storage, no browser inference, no forced quotas. No artificial gates.
## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Historical authority | P0 | IMPLEMENTED | 4 | R03 validated 240/240 source eligibility |
| Knowledge-state projection | P0 | IMPLEMENTED | 4 | R03 14 typed tracks/1 comparison/0 perspectives; R04 extractive digest implemented |
| Generalized semantic inference | P0 | IN_PROGRESS | 4 | R03 clause-only no improvement; R04 episode witness standalone 6/7, model/integrated replay pending |
| Editorial selection | P0 | IMPLEMENTED | 4 | R04 extractive briefing implemented; configurable MCDA pending |
| Hosted verification | P1 | IN_PROGRESS | 4 | R03 seven candidate viewports, zero Main Insight requests; R04 recovery and performance pending |
## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | Defect | P0 | ACCEPTED | Missing production manifest | yes |
| ISS-002 | Defect | P0 | ACCEPTED | Current rank only and weak continuity | yes |
| RISK-001 | Risk | P0 | INVESTIGATING | Weak source excerpts, uncertain semantic relationships | yes |
| DEC-001 | Decision | P0 | ACCEPTED | Producer only; no Main changes | yes |

## Stage 2 evidence and remaining work
Draft PR https://github.com/reallakshman19/NWv-7/pull/298 . Production code checkpoint a1c8d7547395109c8994b104c694f3aef0ac27b2. Concept: agents/lsie/CONCEPT_NOTE.md. Shared Drive copy write accepted: https://docs.google.com/document/d/1nSJ2Zp7rlcqNLmymvqKphewJpXyTxRi1TqnkLCcxnN8/edit ; content readback HTTP 429, not verified. Existing CI: https://github.com/reallakshman19/NWv-7/actions/runs/48983170177 and https://github.com/reallakshman19/NWv-7/actions/runs/48983170183 in progress at checkpoint; seven source-backed replay checks added but not executed locally (Git DNS unavailable). No deployed or independent accuracy claim. Existing publication eligibility stays unchanged; new rank index not yet active as selection. No new Main source files changed. No merge.
## Next five production tasks
1. LSIE-01B recover actual historical rank inputs from genuine Git history and activate rolling anchor union (5 days, 15 editions where available), not browser-local observations.
2. LSIE-02 stable issue membership and open-source semantic inference (compare 3 approaches, 200 independent pair labels), not more lexical patches.
3. LSIE-03 knowledge-state and novelty (300 claims/50 same-day comparisons where available; >=10 real issues), not label count.
4. LSIE-04 editorial ranking and compact publication (up to 10 actual eligible stories, 100% traceable displayed facts), not forced quotas.
5. LSIE-05 independent refresh/publication and performance (200 genuine updates, 1k/3k/5k/10k real archive when available, seven viewports, 30 paired timings), not full archive recomputation or CI-only acceptance.

## Stage 3 — R02 consolidated production increment
Baseline R01 raw run https://github.com/reallakshman19/NWv-7/actions/runs/48983170177/job/150660512313: 15 retained editions, 236 distinct rank URLs, 2570 corpus URLs, 17 latest anchors, 3 published, 2 visible; one typed track/zero material differences. Cold/warm 4078/989 ms, 200-restored incremental projection 1595 ms, desktop/mobile warm p95 140/80 ms, zero extra Main requests. 7/7 structural checks, C5 vacuous. General CI cancelled. 
R02 implementation code/replay checkpoint 3029c206812946741c3aef09177d91bd51fd712a. Historical rank union, original source recovery, snapshot cache, bounded issue lineage, typed source contribution preservation and grammar-independent knowledge track, evidence-driven provisional editorial order, reader dated historical selection, post-merge producer trigger. Main source files unchanged. Real historical inputs staged before replay; no mock. R02 validation pending, local git DNS unavailable. No independent semantic model comparison, no editorial accuracy or live deployment claim. C5 now null when not exercised. New rank history replay checks full producer union, original rank witness, source contribution custody, dated rank highlight and order. 
Shared Drive concept and roadmap updated and text readback verified: https://docs.google.com/document/d/1nSJ2Zp7rlcqNLmymvqKphewJpXyTxRi1TqnkLCcxnN8/edit .
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|---|
| ISS-003 | Defect | P0 | IMPLEMENTED | Current-rank intersection hid published stories; rolling mode retains producer selection | yes |
| ISS-004 | Defect | P0 | IMPLEMENTED | Typed facts lost by angle/procedure grouping; source-local typed statements | yes |
| RISK-002 | Risk | P0 | INVESTIGATING | Full historical corpus producer time/memory and replay coverage | yes |
| DEC-002 | Decision | P0 | ACCEPTED | Provisional lexicographic evidence order; final MCDA configurable after evaluation | yes |
| QST-001 | Question | P0 | INVESTIGATING | Generalized same-issue matching and material-change recall not established | yes |
Next five: see agents/lsie/CONCEPT_NOTE.md R03-A–E. First action: verify actual R02 replay; then implement generalized semantic association and state novelty, not additional qualification loops. No merge.

## Stage 4 — R03 consolidated production increment
R02 actual raw run https://github.com/reallakshman19/NWv-7/actions/runs/48984768466/job/150665597838 . 240 ranked anchors from 15 editions, 124 source-eligible, 22 eligible candidates, 10 displayed, 7 multi-day, 7 historical-only, 13 typed tracks, 1 reported comparison. Continuing-story recognition stayed 8/26 (historical contributor labels). 12/12 structural checks, not independent editorial proof. Cold/warm 8419/1556 ms, incremental projection 2591 ms, desktop/mobile p95 199/126 ms, one expansion outlier 929 ms. Seven browser profiles, zero extra Main requests and expansion requests. Proxy refusals in raw logs; do not imply live production test.
R03 production SHA e5c53da5d1d20ee2a22fc0f63d7b0acbb53bffa3; 13 code/workflow/replay files plus docs (verify diff). Historical source archive ingestion now before ledger; source-local generic issue object/participant alignment, corpus frequency, explicit time and conflicting occurrence handling; baseline/clause-only/combined 210-label replay; source-backed distinct stakeholder positions, repeated signature novelty preservation; provisional evidence order, idle cache persistence and avoid redundant render. No actual new model comparison, independent labels, configurable MCDA, hosted recovery or R03 run result yet. No Main source change, no mocks, no new gate. Browser via existing Chromium CI; local D: unavailable. C10 perspective source custody reports null if no such perspectives. R04 plan in concept note; no merge.
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-005 | Defect | P0 | IMPLEMENTED | 116 historical anchors lacked source evidence; original archived Sections ingestion | yes |
| IMP-001 | Improvement | P0 | IMPLEMENTED | Generic source-clause issue alignment and bounded direct candidate index | yes |
| RISK-003 | Risk | P0 | INVESTIGATING | Independent issue membership precision/recall and distinct-occurrence controls | yes |
| IMP-002 | Improvement | P0 | IMPLEMENTED | Source-backed actor positions and novelty | yes |
| RISK-004 | Risk | P1 | INVESTIGATING | R02 warm desktop latency 199 ms and expansion outlier | yes |
| DEC-003 | Decision | P0 | ACCEPTED | Algorithm comparison first; no semantic score-only admission | yes |
Shared concept and IR prompts created/updated with readback: https://docs.google.com/document/d/1nSJ2Zp7rlcqNLmymvqKphewJpXyTxRi1TqnkLCcxnN8/edit ; Stage 1 https://docs.google.com/document/d/1HmF-swDeTnRgq8SptXhY9y6MUQ29KIkC-w0Pn-pY6h0/edit ; Stage 2 https://docs.google.com/document/d/1w4U8lSAMTD83KGxgJebdv8AHUDC4p41L9UoYISekjkw/edit ; assignment https://docs.google.com/document/d/1H0VdgAnXQqzF30MIqQPS-gWDHlyqEU5Yuj_-MSBvI0k/edit . IR PREPARED only, not dispatched, no independent verdict; disclose Stage 2 only after Stage 1 cold return. R03 falsifiers pending actual replay. Next five R04-A–E in concept note.

## Stage 5 — R04

## R04 production increment — 2026-12-12
R03 actual raw run https://github.com/reallakshman19/NWv-7/actions/runs/48986611558/job/150671445684 : 15 editions, 240/240 source-eligible anchors, 4278 archived URLs, 41 eligible candidates, 10 displayed/multi-day, 14 typed tracks, one reported difference, zero perspectives. 210 historical contributor labels unchanged (same-thread 8/26; clause-only zero new associations). Cold/warm projection 11033/1856 ms, restored-200 projection 3870 ms, manifest/detail gzip 5828/7084 B, desktop/mobile p95 179/132 ms, 911 ms expansion outlier, zero Main Insight requests. Structural checks do not establish independent editorial correctness.
R04 production SHA b7b7cf7026c81d6483f697bb31fa6450b443dfcf: parser-independent rare source phrase + independent context index, bounded source-local witnesses, separate weak related context, explicit occurrence veto retained, deterministic cache dependencies. Standalone exact module replay on 2124 original raw-URL-deduplicated reports and 210 contributor pairs: 9/26 same-thread witnesses, 38/65 same-occurrence witnesses, 2/3 same-report, 2/114 distinct-occurrence same-story witnesses (8 related context, 104 none), 1/2 uncertain related context. Not combined graph results. 6/7 checks passed; two multi-hazard controls remain unresolved, C5 failed. Evidence benchmarks/insight/lsie-r04-standalone-episode-replay.json. New source-first daily extractive digest, not verified material change or semantic novelty, preserves source link when typed comparison absent. Actual three-model advisory replay wired: existing MiniLM sentence embeddings plus pinned local DeBERTa and MiniLM2 NLI, both directions; no NLI-to-story equivalence or production score-only admission. Runtime model execution not yet measured; no independent label claim. Reader rolling-mode no longer subscribes directly to Main news envelope, absent publication offers explicit recovery/legacy choice rather than automatic expensive fallback. No Main source change, no merge, no new gate. Configurable MCDA, independent labels, model inference results and hosted recovery remain outstanding.
## R05 next five substantial tasks
1. R05-A: reconcile actual full graph on 240/240 ranked anchors and 210 historical labels, including two unresolved multi-event controls; compare actual member changes, not raw witness counts.
2. R05-B: evaluate the three pinned semantic models on the 210 actual pairs and 200 cold independent pairs where provided; use source-backed issue identity and negative controls; reject direct entailment-to-issue mapping.
3. R05-C: 300 independent claim annotations and 50 same-day comparisons across >=10 real issues if available; distinguish new information, repetition, attribution and genuine material changes; no invented novelty.
4. R05-D: configurable six-criterion MCDA and rank explanation with source-linked briefings, up to ten eligible stories; avoid artificial quota and fixed weights without settings.
5. R05-E: 200 restored real reports; seven actual browser viewports and 30 paired samples each desktop/mobile; target <=150 ms warm p95, <=50 ms expansion, zero Main requests; investigate 911 ms outlier, verify lightweight recovery and eventual hosted publication only after authorized merge. No full archive recomputation or browser NLP.

| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-006 | Defect | P0 | INVESTIGATING | R03 clause alignment no new relation on 210 actual contributor labels | yes |
| RISK-005 | Risk | P0 | INVESTIGATING | Two multi-event distinct-occurrence controls survive standalone episode matching | yes |
| IMP-003 | Improvement | P0 | IMPLEMENTED | Parser-independent source episode witness and distinct extractive contribution digest | yes |
| IMP-004 | Improvement | P1 | IMPLEMENTED | Rolling reader direct Main context isolation; explicit legacy recovery | yes |
| QST-002 | Question | P0 | INVESTIGATING | Pinned model runtime utility and independent same-issue truth | yes |
Stage 1 preserved to protect cold review, Stage 2 updated; IR remains PREPARED. R04 local standalone replay actually executed through connector JS on original pinned reports, not full graph; no mock. No merge.