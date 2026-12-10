# INS-R01 — PR #290 workreport
## 0. PR Mission Control
| Field | Current |
|---|---|
| Mission | Core news segregation, occurrence and reader intelligence |
| Source issue/task | INS-R01 Owner explicitly confirmed full hygiene and all B3/C3/V1 tasks, 10 Dec 2026 |
| PR | #290 draft |
| Branch | feat/ins-r01-event-briefing |
| Base | a0563d0ebbcc479c2b2bfcae9e5c89b1365c489b; Main 7c2a06997f7c1775700db4bab38e8280d1e965de advanced 2 data-only commits |
| HEAD | fdf8d687d067c36c71b6ee8a9ceee692701b2a94 prior report parent; enclosing production commit is authoritative |
| PR status | OPEN DRAFT — no merge |
| Current stage | 3 — integrated production development and verification |
| Last completed stage | Stage 2 design and prior B3 catalog production checkpoint |
| Engineering status | IN_PROGRESS |
| Exact next action | Read exact-head 180-pair replay and stage/pair profiles; compare 2 concept regressions, false compound associations, startup and V1 relay |
**Handover in 60 seconds:** Schema crash corrected; NW 12/12 starts, 2/2 browser, 100 topic labels 95 hits, 8 real revisions. However 180-pair replay TP10 FP2 FN86 TN82, core grade D, 2 concept tests fail, 1000-row latency +94%. Heap improved. V1 preview success, actual host not verified. Highest risk: semantic under-merging and multi-hazard scope. Next: shared typed occurrence/thread reference model and identity reconciliation, profile before incremental optimization. No merge.
## 1. Mission and engineering intent
Transform reports into traceable distinct occurrences and related coverage; preserve original publication, attributed claims, source origins and accessible full catalog. User consequence: avoid repetitive news, false event grouping and memory-heavy startup. Scope B3/C3/V1; reuse existing acquisition, ranking, worker, cache and four detail views; no new DB, parallel engine, paid API, mocked acceptance, artificial gate or unapproved merge. Existing policy thresholds reused; Balanced/Engine order selectable in UI. Keep legacy oversized files to integration-only changes; new modules <300 lines.
## 2. Mission status
| Work Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| B1/A1 | P0 | VALIDATED | 2 | Bounded NW projection/browser |
| B2/A2/C2 | P0 | VALIDATED | 3 | Prior actual NW evidence; recall unchanged |
| B3 typed occurrence | P0 | IN_PROGRESS | 3 | NW 180/180 observable; 10 TP/2 FP/86 FN/82 TN; semantic regression |
| B3 revision continuity | P0 | IN_PROGRESS | 3 | 8 real revisions (5 unchanged timestamp), 3 Python tests pass; durable occurrence identity unresolved |
| C3 compact catalog and lazy projection | P0 | VALIDATED | 3 | NW 2/2 actual browser, heap lower in 4 paired startup classes; scope bounded |
| C3 editorial display | P0 | IMPLEMENTED | 3 | Balanced/Engine order configurable; reader benchmark pending |
| C3 indexed retrieval | P0 | IN_PROGRESS | 3 | 60 matched runs; 1000-row median 1579->3064 ms, target missed |
| V1 parity | P0 | IN_PROGRESS | 3 | 17/17 shared file hashes identical; Netlify preview success; actual Chromium host DNS unavailable |
## 3. Engineering item register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P1 | INVESTIGATING | V1 bundled freshness vs relay | yes |
| ISS-002 | defect | P1 | VALIDATED | Generic NDTV 21/21 source predicate | yes |
| ISS-003 | defect | P1 | IN_PROGRESS | Durable event identity unresolved | yes |
| ISS-004 | defect | P0 | IN_PROGRESS | Factual claim transitions narrow | yes |
| RISK-005 | risk | P0 | IMPLEMENTED | Agency vs independent origin | yes |
| ISS-006 | defect | P1 | VALIDATED | 43/43 natural revision signatures | yes |
| RISK-007 | risk | P1 | IMPLEMENTED | Shared reference, race pending | yes |
| IMP-008 | improvement | P1 | IN_PROGRESS | Reader UI | yes |
| RISK-009 | risk | P1 | INVESTIGATING | Ranking importance | yes |
| QST-010 | question | P0 | INVESTIGATING | V1 actual integrated runtime | yes |
| DEC-011 | decision | P1 | ACCEPTED | Reuse cache/comparison context | yes |
| DEC-012 | decision | P1 | ACCEPTED | Conservative claims | yes |
| DEBT-013 | debt | P2 | DEFERRED | Legacy oversized modules | yes |
| RISK-014 | risk | P1 | IN_PROGRESS | Legacy card consumers | yes |
| ISS-015 | defect | P0 | VALIDATED (NW) | Historical summary incorrectly shown as occurrence; distinguish linked headline and context | yes |
| IMP-016 | improvement | P1 | VALIDATED | 390px compact controls | yes |
| ISS-017 | defect | P1 | IN_PROGRESS | Six observability jobs use obsolete card selector; support both actual interfaces | yes |
| ISS-018 | defect | P1 | IMPLEMENTED | Health action must reveal enclosing collapsed details | yes |
| ISS-019 | defect | P1 | IMPLEMENTED | Missing explicit Reuters relay suffix; no inferred independent source | yes |
| RISK-020 | risk | P1 | INVESTIGATING | V1 Actions absent | yes |
| ISS-022 | defect | P0 | IMPLEMENTED | Duplicate lineage; replay now resolves aliases | yes |
| ISS-023 | defect | P0 | IMPLEMENTED | Correct centroid, actual arithmetic check pending | yes |
| IMP-024 | improvement | P0 | IMPLEMENTED | Full discovery, compact transport and lazy projection | yes |
| RISK-025 | risk | P0 | INVESTIGATING | Legacy incremental full catalog invalidation | yes |
| RISK-026 | risk | P0 | IN_PROGRESS | Prior 123MB desktop median vs 15.9MB; compact payload and lazy detail candidate | yes |
| ISS-027 | defect | P0 | IMPLEMENTED | Broad topic-only SAME conflates related coverage; typed comparison and explicit links | yes |
| ISS-028 | defect | P1 | IMPLEMENTED | Label replay ignored hard duplicate lineage | yes |
| RISK-029 | risk | P0 | INVESTIGATING | Frozen full parity fails due intended new contract/centroid; preserve exact dedup and compare same-policy exhaustive retrieval; new replay pending | yes |
| DEC-030 | decision | P1 | ACCEPTED | Balanced/engine briefing selectable, no new ranking engine | yes |
| QST-031 | question | P0 | INVESTIGATING | Stable event ID under seed replacement and durable revision observations | yes |
| ISS-032 | defect | P0 | IMPLEMENTED | Actual collector sourceGroup string passed to values.map; explicit typed entity keys and arrays | yes |
| ISS-033 | defect | P0 | IMPLEMENTED | Different response verbs split same incident; explicit named ongoing-incident evidence ahead of legacy action mismatch | yes |
| IMP-034 | improvement | P0 | IMPLEMENTED | Multi-label headline topic and reporting type segregation, distinct article revision lane | yes |
| ISS-035 | defect | P0 | IMPLEMENTED | Same-ID source revisions lost during overwrite; bounded history in existing snapshot, hash and reader | yes |
| RISK-036 | risk | P0 | INVESTIGATING | Previous candidate 0/12 startup and 0/2 browser; no new runtime evidence yet | yes |
| RISK-037 | risk | P1 | INVESTIGATING | Label pairs correlated and same-edition reserve; independent IR needed | yes |
| ISS-038 | defect | P0 | INVESTIGATING | Semantic regression, 2 failed 24h concept tests | yes |
| IMP-039 | improvement | P0 | IN_PROGRESS | Indexed association +94% at 1000 records | yes |
| RISK-040 | risk | P0 | INVESTIGATING | Independent thread/occurrence labels still required | yes |

| DEC-041 | decision | P0 | IMPLEMENTED | Story thread versus direct occurrence evidence, actual member not centroid | yes |
| ISS-042 | defect | P0 | IMPLEMENTED | Compound hazard scope compared separately; all-member veto | yes |
| IMP-043 | improvement | P0 | IMPLEMENTED | Edition-local source reference index and prepared shared matcher, phase and pair metrics | yes |
| RISK-044 | risk | P0 | INVESTIGATING | Thread precision/recall, indexed/exhaustive parity, seed continuity | yes |
## 4. Current evidence
Exact prior NW head 2e5a157e7e1600374ba644c25e5a3fd4fdad3ff3: full CI 48501681971 success; dedicated 48501681978 success; all six observability jobs 48501681981 failed readiness /insight. Root cause old .icard selector; actual reader buttons present. Prior single desktop 3269ms, mobile 2634ms, 8 interactions <50ms, not paired improvement. Main advanced only civic data one commit. Real source labels: 40 positive and 20 distinct pair expectations. Four matching relay/publisher cases across hosts are not proof of common authorship. C1 origin labels, C2 membership/negative contrasts, C3 revision/stale races, G1 compact mobile, G2 acquisition count: full outcome pending. 30 developments and 10 verified wire chains still outstanding. Native tests and benchmarks are advisory evidence, not new gates. No independent acceptance of own code.
## Prior checkpoint history (preserved)
## 4. Validation
Five falsifiers C1 wire, C2 occurrence/delta, C3 stale/revision, G1 browser/accessibility, G2 membership and compute isolation: NOT_RUN. Source-level Stage 1 checks remain separate. No independent acceptance of own work.

## 5. Stage 2 PR checkpoint — 10 December 2026
PR #290, draft only. Production checkpoint 01eb652f70d3371a6c1da6630ca8b7696fc6b5f5; enclosing commit adds typed filing-state transition and moves this same report to PR290_workreport.md. Source changes shared byte-for-byte across applications. No merge/deploy.
INS-B IMPLEMENTED in part: real NDTV generic navigation predicate, one worker reference clock, revision-sensitive content signature, explicit attributed agency vs publisher family distinction, narrow typed source claim transition for 10-Q filing (awaited -> filed), explicit correction markers only. Full event identity, 120 pairs, 30 developments, 20 origin cases and distinct occurrence adjudication remain outstanding. Selection reconciliation by unique membership overlap, not durable event identity; ambiguity shown rather than silently redirected. No new DB or acquisition path.
INS-A IMPLEMENTED in part: shared projection and responsive Overview/Timeline/Perspectives/Sources, search, topic/region, sort and back. Existing diagnostics collapsed, existing Health registration retained. Following integration, actual accessibility and mobile scroll validation pending. Existing oversized legacy files touched only at integration points; new modules each <300 lines. Old ICard export retained for existing compatibility tests, not active reader list.
INS-C IN_PROGRESS: advisory workflow runs projection checks and existing real-corpus engine replay; compiled Chromium desktop/mobile scripts preserve screenshots and measured timings. Existing CI unchanged. Six authentic historical files confirmed (NW 891/1000/1000, V1 795/845/915) and 21 raw navigation records observed, 0 byline fields across these six edition observations (wire prefixes can still exist). These are corpus input counts, not pipeline/visible counts. C1–C3 and G1–G2 full production outcomes NOT_RUN until actual outputs. No measured performance improvement. Future 48 paired runs and host relay checks outstanding.
Register dispositions: ISS-002 code implemented, real predicate execution pending; ISS-004 bounded claim/correction semantics implemented, broad claim extraction deferred to annotated cases; RISK-005 implemented display separation, origin chain proof pending; ISS-006 signature implemented, real refresh proof pending; RISK-007 shared reference implemented, delayed acquisition proof pending; ISS-003 partial local reconciliation, stable occurrence registry pending; IMP-008 partial implemented; ISS-001/RISK-009/QST-010 remain investigation. DEC-011 reused existing compare context/cache; DEC-012 source attribution grammar deliberately narrow; DEBT-013 legacy oversized page and VM retained for compatibility pending modular extraction; RISK-014 prior browser script targets ICard markup and needs compatibility review. Highest risk: actual candidate runtime/quality differs from source projection. Exact next action: read CI and advisory evidence for exact head, fix observed failures, extend real event annotation and same-input benchmark. No independent acceptance of own code.

## 6. Exact checkpoint evidence and corrective action
NW candidate 7780caa0ac70e87c2c2a6fc7f368da16a0725e9e: workflow 48501177038, six new real-source projection tests passed; existing real-corpus engine replay 1/1 passed. Workflow 48501176948: 60 Breaking News regression tests passed; smoke lint failed on two new UI issues (exported constant in component file and synchronous effect setState). Browser setup failed before compile because ubuntu-latest resolved to unsupported Ubuntu 26.04. Fixes in this enclosing commit: localize constant; conditional derived state on edition change instead of effect setState; pin advisory workflow to supported Ubuntu 24.04 as existing browser CI. No lint suppression or test weakening. V1 CI results not yet visible. Separate source-function evaluation across six editions: 21/21 observed NDTV navigation rows recognized, 43/43 naturally revised same-ID records produce different revision signatures, 5,446 raw edition rows projected by controlled ledger with no ID loss, filter leaves signature unchanged. This is source-level evidence, not actual clustered membership. Source corpus had no explicit wire credits under current shared parser; real wire chain falsifier still NOT_RUN. Gold pair: no new claim or correction, two publisher families, zero attributed agency origins. Native CI positive filing test passed. Browser evidence pending exact enclosing commit. Keep all remaining risks and planned annotation/benchmark scope open. No merge/deploy.

## 7. B2/A2/C2 actual evidence and corrective action
Exact head ec1409312698c33c89ceaffd9e7eb60b2903d358, advisory run 48507967864 artifact 16385137429: actual compiled Chromium desktop/mobile both PASS (10 events each, 1000 rows). One Insight snapshot request before and after search and all four views. Source assertion now linked headline with separate historical context; mobile controls single row. 6/6 earlier projection and 3/3 new source assertions/relay tests passed, existing real-corpus test 1/1 passed. 24/24 paired startup measurements pass. Desktop cold median 2563.9→2562.2 ms, warm 2466.7→2457.1; mobile cold 2150→2118, warm 2440.1→2456.3. 30% target NOT met. No false claim of startup improvement. Annotated-replay.log explicitly shows no tests discovered because normal vitest.config only includes src; advisory workflow green is NOT proof of engine pair accuracy. ISS-021: test discovery defect, corrected in enclosing commit by dedicated config (no new production gate), baseline replay log retained, actual normalization/core phase measurement added. INS-B2 further 15 source-labelled claim comparisons, two positive cases (reported Nvidia filing state and Carney declared intention after previously unannounced stance) and 13 negative; actual new test execution pending. No fabricated actual attendance or independent confirmation. Remaining V1 actual browser and pair replay, full 48 measurements, genuine syndication provenance, stale/withdrawal runtime tests, durable occurrence identity and performance profile. Do not merge. 

## 8. Owner-directed INS-B3/C3 architecture checkpoint (10 December 2026)
Mission: replace top-ten-only discovery and capped duplicate diagnostics with a complete source-grounded event catalog; keep one engine and legacy featured contract. Owner "ok proceed" treated as approval to continue existing hygiene, not merge. Prior measured head retained in history. New checkpoint implementing full ranked discovery, uncapped duplicate promotion lineage separate from eligible evidence, vector-sum centroid, deterministic tie-breaking, source-metadata facets, attributed development/context lanes, bounded displayed list and full-catalog search. New actual-edition tests cover five challenges. Existing large orchestrator/dedup modules touched only at integration points; new modules under 300 lines. 
| ID | Status | Evidence / next action |
|---|---|---|
| ISS-022 | IMPLEMENTED | Duplicate-to-survivor lineage retained, excluded/ambiguous chains not counted; real replay pending |
| ISS-023 | IMPLEMENTED | Correct vector-sum centroid; exact edition vector test pending |
| IMP-024 | IMPLEMENTED | Complete ranked discovery and classification facets; browser and cache transport verification pending |
| RISK-025 | INVESTIGATING | Incremental legacy update explicitly drops stale full discovery extension; complete revision-aware incremental reconciliation still needed |
| RISK-026 | INVESTIGATING | Full catalog materialization/serialization may cost memory and startup; profile, lazy projection, optimize indexed matching |
| ISS-003 | IN_PROGRESS | Occurrence IDs/thread registry and revisions not solved by this checkpoint |
| RISK-009 | IN_PROGRESS | Editorial diversity and action/object matching remain open |
Handover: next verify exact-head CI and run real held-out corpora; then implement constrained occurrence/thread model and revision-aware incremental ownership before performance claims. No independent acceptance, no merge or deploy. Five new tests committed but not yet executed. No claim of improved recall or 30% speed.

## 9. Architecture checkpoint B3/C3/V1 — 10 December 2026
Prior head 1e254e48: exact artifact 16387159718, SHA-256 d2f7e5b301b443e08a7e9c5ae45bbcea96e070f13e99e0d95257d1ea2170adfc, shared https://drive.google.com/file/d/1j445S5fpWzQECsZvoRgQD2LFB2zxDFFf/view. Same 17 TP, 0 FP, 20 FN, 15 TN, 8 unobserved (replay ignored duplicate lineage). Desktop cold median heap 15.9→123MB, startup 3174→3244ms; mobile cold 2649→3317ms. 2/2 viewports, request count 1→1, 24/24 startup rows. Observability 5/6 jobs pass; exact pipeline deep parity fails on changed output/centroid (72 test files pass, 1 fails). CI validation job success. V1 no Actions runs returned.
Changes: one existing worker, conservative inverted candidate index with exhaustive reference (score bound .38 when no shared keys), explicit typed occurrence relations and source/subject/action/named evidence; shared Breaking News matcher reused without urgency logic; broad topic alone becomes related rather than same; related links retain source IDs; all-member occurrence conflict veto maintained; seed ID removes ordinal but durable replacement/merge/split unresolved. Compact ranked catalog drops per-parent debug payload, lazy detail/factual projection, related occurrence navigation and UI selectable balanced/engine briefing. No hardcoded 20 missed-match patches. Existing exact dedup parity retained; legacy full-output comparison now logs intentional changes against Main and proves indexed vs exhaustive same-policy membership, lineage and links (not claim of quality gain). Advisory workflow explicitly includes real catalog tests and 10 repetitions per size per variant. All five production falsifiers pending new head; previous artifact is bounded negative evidence, not validation of new code. No claim of target 80% recall/30% speed. Next inspect new CI and artifacts, complete held-out labels, bounded revision history, exact incremental reconciliation, actual V1 relay/browser and unrelated tabs. No merge.

## 10. Owner-approved continued B3/C3/V1 checkpoint
Measured parent NW 90b97d5, V1 4d34893. Actual NW CI 2904 passed, 3 failed, 18 skipped, 1 failed suite (five tests skipped by beforeAll); observability 0/6; actual browser 0/2 and candidate 0/12 vs baseline 12/12 starts. Annotated replay crashed at occurrenceAssociation.ts:24 values.map because collector entities.sourceGroup is string; real-snapshot alternative adapter ran grade D, avgAngles 1.3. Prior evidence ZIP SHA256 7d0664acfcfbee8018d866639031fa6c85d4ccc2c53e9befea92b8f9aa84fa57 at https://drive.google.com/file/d/1-uqSjU0ezrwGMXmE_GQDbWD4RHzuEIh5/view. V1 Netlify preview success but no Actions or actual runtime receipt. No new gate or test weakening. Correct actual entity contract via typed whitelist, reuse existing occurrence conflict veto, allow named ongoing reference across report/reaction/analysis (not general subject merging), improve candidate retrieval ordinary title overlap. Add 100 manually annotated headline topics from source-stratified actual edition, 120 additional explicitly grouped pair labels (180 total, 60 reserve; correlated pairs and same edition, not independent IR), 8 actual same-ID/URL revisions from pinned two publications, 5 same publication timestamp. Collector retains prior source text only within existing retention and byte budget; no additional news records, hash includes versions, reader distinguishes article revisions from factual developments and reporting types. Existing 60 scale and paired browser workflows reused. All new exact-head results NOT_RUN at commit creation. No merge. Detailed unresolved RISK-025 incremental full catalog, QST-031 identity reconciliation, RISK-026 heap, V1 managed relay, 30 development/20 origin cases remain open. Next exact-head CI and actual artifacts, then independent IR after cumulative >2000 LOC subject to owner confirmation.

## Measured B3/C3/V1 checkpoint — 10 Dec 2026
Exact measured NW production head a0e96bb2cd2acd2b22a0fe3d3f81852c43d1c45e; V1 production head 75d86c83ff864f1b184172de03005d39d5ad31ec. This report-only commit does not change executable code; no redundant CI intentionally requested. NW remains draft.
NW CI 48526643383: 2912 pass, 2 fail, 13 skip; both 24h multi-angle concept failures. Observability 48526643381: six comparison jobs pass; IR profile skipped. Actual browser 2/2, 12/12 candidate startup, 24–47ms interactions, 1->1 acquisition requests. Real replay 180 labels, Main TP20 FP2 FN62 TN66 unknown30; candidate TP10 FP2 FN86 TN82 unknown0. Candidate precision 83.33%, recall 10.42%; Grade D. 100 topic primary matches 95/100 (not multilabel precision). Eight real revisions, five unchanged timestamps, Python history 3/3. 60 matched timings, 100/500/1000 medians Main 53/480/1579ms candidate 82/900/3064ms. Heap MB desktop cold/warm 30.5/37.6->20.1/29.3, mobile cold/warm 39.7/38.6->28.0/35.6. Startup slower despite lower heap. V1 deploy preview ready, actual host DNS failed. 17/17 shared source hashes identical.
ISS-038 P0 INVESTIGATING: semantic regression and failed 24h concepts; distinguish episode-reference evidence from occurrence identity, preserve explicit compound scope; no threshold tuning to known labels. IMP-039 P0 IN_PROGRESS: 60 matched runs exposed +94% compute; profile repeated pair work, reuse evidence, incremental refresh. RISK-040 P0 INVESTIGATING: independent evaluation still needed; reserved pairs same edition and correlated. C1 revision PASS bounded, C2 semantic FAIL, C3 performance FAIL, G1 browser PASS bounded, G2 source parity PASS, host parity NOT_RUN. Next 3: B3-R 180 pairs + independent thread/occurrence labels, 2 regression tests; C3-R 60 paired timings, 24 actual distinct browser scenarios and incremental proof; V1-R 60 pairs,15 developments,10 origins,24 startups,five tabs. Independent IR recommended, owner confirmation pending. No merge.
Evidence: https://drive.google.com/file/d/1ME6ufx3BA0HHV-QAVwWessV1KmnczQ6i/view (SHA256 704b0279d3540aff4535366e724bb1820e85dbc96de5126a3787d3636f38d639); shared report https://docs.google.com/document/d/1zDYOgm8joJ3hxbLFPGJbf4C3qBZE20TVwV-_RLta2Eo/edit

## B3-R/C3-R production checkpoint
Owner confirmed continuation. Actual previous artifact re-opened: 2 false merges both individual Kaani vs two-cyclone roundup; 86 missed pairs. Production design separates thread membership from direct occurrence reference groups: per-edition immutable text features, inverted candidate retrieval without arbitrary top-K, actual member evidence, explicit all-member conflict and compound scope veto, complete-link direct groups, weak thread chain veto. Existing topic rules, centroid arithmetic, ranking, source revisions and shared breaking identity reused. No article-pair-specific exceptions, no threshold lowering, no new DB or worker. Phase timing and association counters added to existing real replay. Legacy membership metrics retained; direct-vs-thread output separately recorded. All five current falsifiers pending exact-head execution. Occurrence anchor IDs edition-local, not durable source IDs; cross-edition split/merge continuity and incremental full result reconciliation outstanding. V1 runtime remains unverified; local Chromium DNS unresolved. Next: exact CI, 180 labels, 60 scales and actual 24 browser scenarios; independent IR approval still outstanding. No merge.
