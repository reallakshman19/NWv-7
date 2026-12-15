# Insight refresh resilience R01 — producer

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Reliable Insight refresh and source-rank synchronization |
| Source | Owner approved RCA, 15 Dec 2026 |
| PR | 304 (draft) |
| Branch | fix/insight-refresh-resilience-r01 |
| Base when opened | 6a0e0d721be95930be388c1239723154a6bd224c |
| Production checkpoint | ba74515ab797d93ba415f5e0e151d2ce0ba6d91d |
| Stage | 3 — CI integrity audit |
| Engineering status | IN_PROGRESS |
| Exact next action | Verify revised CI outcome receipts; resolve V1.1a execution and external scheduler |

### Handover in 60 seconds
3-hour cron averaged 16.4h. Existing observer and Cloudflare stateless supervisor are reusable; extend primary acquisition with five trusted event wakes and check actual native/reader/rank clocks inside lock. Real latest Main is read rather than reranking differently. GitHub remains authority. V1.1a PR17 keeps independent native projection. Highest risk: independently deployed Cloudflare scheduler not confirmed. No merge without Approved.

## 1. Mission and engineering intent
Avoid scheduled-event dependence, stale-source relabeling, app rebuild dependence or duplicated intelligence. Existing RSS, native and LSIE producer remain unchanged. No paid service or storage changes. Catch-up no-op when actual clocks are current; preserve consumer mode and manual refresh. Cloudflare supervisor activation is operational configuration, not new code.

## 2. Mission status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| R01 trusted catch-up and lock | P0 | IMPLEMENTED | 2 | Five workflow sources; 7 tests pass CI run 49445801358 |
| R02 rank sync | P0 | IMPLEMENTED | 2 | Compare latest Sections to manifest rank |
| R03 delivery | P0 | IMPLEMENTED | 2 | Paired PR17; raw Git source evidence |
| R04 UI refresh | P0 | IMPLEMENTED | 2 | Paired PR17 |
| R05 integrated production | P0 | IN_PROGRESS | 3 | Remaining CI, 48h observation after activation |

## 3. Engineering item register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | Missing scheduled runs | yes |
| ISS-002 | defect | P0 | IMPLEMENTED | Rank lag and concurrent Sections update | yes |
| DEC-001 | decision | P0 | ACCEPTED | Reuse existing collector/lock and independent supervisor | yes |
| RISK-001 | risk | P0 | IN_PROGRESS | GitHub-wide scheduler delay requires actual independent external cron | yes |
| RISK-002 | risk | P0 | IN_PROGRESS | V1.1a native server credential/relay configuration not verified | paired |

## Falsifiers
CI 49445801358 step Verify catch-up on actual retained editions succeeded: C1 rank advanced, C2 overdue, C3 missing reader, C4 missing native, C5 no duplicate synchronized edition, G1 manual dispatch, G2 future rank. Full CI still in progress at checkpoint. These are clock/decision replays, not live 48-hour uptime. No merge or external deployment performed.

## Next five tasks
1. Verify both exact PR heads and all critical CI runs.
2. Verify existing Cloudflare supervisor deployment and selected Insight schedule; no new worker or storage.
3. Test native private delivery and 3 transport paths including fallback.
4. Actual browser at 7 widths, then 30 refresh journeys.
5. Observe 16 intended refreshes over 48h after activation; report genuine clocks, no synthetic news or silent regressions.

## R05-A integrated verification, 15 Dec
- Exact previous HEAD 2a4045bc85117bfec672114b2feee8fc4bc43587: Insight Refresh 49446101311 completed success; seven targeted cases passed, actual Chromium archive reader and publisher probe passed. Pages and Netlify release inspection passed.
- CI 49446101261: 3,142 unit tests passed, 2 failed, 17 skipped; 3 additional failed suites. ENOENT for Dec 8 archive and disappearing filing/gold witness. ISS-003: historical gold tests accidentally depended on live retention. Pin four unchanged original Git blobs (3,891 record observations) outside public, retain original assertions; dynamic checks remain live. New full CI must confirm results. Main drift is data-only; no merge or rewrite of Main.
- V1.1a PR17 has a Netlify deploy preview but no observed GitHub Actions run. Live endpoint access unavailable from current session. Independent scheduler account not verified. Do not infer production activation.

## R05-C CI integrity audit
- Exact checked HEAD 49dceb4e6f23fde59d7b84405a930342471f8300: full CI 49448728088 succeeded: 3161 passed, 17 skipped, 0 failed; 490 suites passed and 6 skipped. Fifteen historic development controls passed, no unobserved cases. Insight 49448728117: seven decision tests passed, semantic replay and archive browser success.
- ISS-004: green workflow masked an advisory browser failure. Job 152218241191 failed actual hidden-tab precondition before application assertions; primary was visible/unfocused after sibling activation. Local real Chromium/Xvfb/Playwright reproduced the precondition in both isolated and default browser contexts, including minimized window. No DOM visibility mock and no claim of app defect or hidden/resume pass.
- CI now publishes actual step outcomes in summary, not normalized conclusions; retains original advisory policy and all real assertions. Native visibility replay records preconditions at both viewports and fails the evidence case when not observed. Separate full-screen data-only Insight replay passed desktop and mobile; not a substitute for hidden-tab evidence.
- PR documentation advisory failed due to missing template fields; correct PR metadata rather than removing validator. No new merge gate, no merge, no production deployment. New CI execution pending.
