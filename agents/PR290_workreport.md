| HEAD | 7780caa0ac70e87c2c2a6fc7f368da16a0725e9e (tested checkpoint; enclosing commit fixes lint and runner compatibility) |
| Field | Current |
|---|---|
| Mission | Source-grounded Insight event briefing |
| Source | Owner 10 Dec 2026; Stage 2 assignment 1zDYOgm8joJ3hxbLFPGJbf4C3qBZE20TVwV-_RLta2Eo |
| PR | PENDING |
| Branch | feat/ins-r01-event-briefing |
| Base | a0563d0ebbcc479c2b2bfcae9e5c89b1365c489b |
| HEAD | base before report commit |
| Stage | 2 — contributor initialization |
| Last stage | Independent design return (separate Drive doc) |
| Status | IN_PROGRESS |
| Exact next action | Integrate evidence projection, reader UI, and revision continuity, then real-corpus validation |
Handover: implementation not yet written; highest risk misleading claim/origin semantics. No merge or deploy. Existing Main already includes comparison-context and cache continuity work also in PR269 diff; do not reimplement those paths. PR268/269/260 touch InsightPage; recheck overlap before merge.
## 1. Mission and engineering intent
Use existing pipeline and delivery, not parallel engine; keep reading available with warnings. Distinguish publisher labels from explicitly attributed origin; do not assert factual developments from keywords. No new DB, paid APIs, gates or unrelated tabs. Owner asked all three packages now; full hygiene assumed in absence of separate answer.
## 2. Mission status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| INS-B evidence / revision semantics | P0 | IN_PROGRESS | 2 | frozen independent report |
| INS-A reader projection | P0 | IN_PROGRESS | 2 | approved design |
| INS-C actual replay / browsers | P0 | NOT_STARTED | 2 | pending candidate |
## 3. Engineering item register
| ID | Type | Priority | Status | Summary | Current PR |
|---|---|---|---|---|---|
| ISS-001 | defect | P1 | INVESTIGATING | V1 bundled freshness vs relay | yes |
| ISS-002 | defect | P1 | ACCEPTED | Generic NDTV navigation | yes |
| ISS-003 | defect | P1 | ACCEPTED | Ordinal/seed cluster identity | yes |
| ISS-004 | defect | P0 | ACCEPTED | Lexical delta presented as fact | yes |
| RISK-005 | risk | P0 | ACCEPTED | Publisher labels not independent origins | yes |
| ISS-006 | defect | P1 | ACCEPTED | Revision-only signature omissions | yes |
| RISK-007 | risk | P1 | INVESTIGATING | Independent clocks | yes |
| IMP-008 | improvement | P1 | ACCEPTED | Reader-focused UI | yes |
| RISK-009 | risk | P1 | INVESTIGATING | Ranking prioritizes tree richness | yes |
| QST-010 | question | P0 | INVESTIGATING | Actual integrated output/relay/browser | yes |
| DEC-011 | decision | P1 | ACCEPTED | Reuse existing compare context/cache ownership; no duplicate PR269 changes | yes |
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
