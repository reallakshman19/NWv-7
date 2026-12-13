# PR303 — Freshness independence R02
## 0. PR Mission Control
| Field | State |
|---|---|
| Mission | Decouple news delivery from deployment; recover missed scheduled acquisition |
| Source task | Owner-approved FR-A–E concept note |
| PR | #303 draft, open, no merge |
| Branch | feat/freshness-independent-delivery-r02 |
| Base | 9802813d025d68baaa05e15174076748f3f71e47 |
| Production checkpoint | R07 commit containing this report; parent eb225ce628eaf545abeb3078ccc41bafcbcc16b5 |
| Stage | 7 — independent review corrective batch |
| Last completed stage | Stage 5 — 3157 smoke, 30/30 Chromium, Netlify/Pages pass at 43a9b03 |
| Engineering status | IN_PROGRESS |
| Exact next action | Inspect R07 exact-head CI; verify scope, concurrency and complete edition behavior; configure authorized relay and scheduler |
### Handover in 60 seconds
Stage 3 actual CI: 3151 pass, 0 fail, 16 skip, 28/28 Chromium cases including 4/4 data-only update. Stage 4 preserves recovered lane epochs, adds outbound budgets and opt-in release digest; source-to-UI clocks are recorded for Sections. Real host RSS: 10/10 feeds, 10 subrequests, 339 ms wall, 174 ms Node CPU. Highest risk: aggregate RSS parser is expensive relative to Workers Free CPU; compare streaming relay + existing browser parser. New HEAD CI pending. No deployment or merge.
## 1. Mission and Engineering Intent
Source evidence: Sections 9h01m gap, weather 7h04m and Breaking 5h38m. Preserve genuine source clocks, existing producer and editorial engines, GitHub sole persistent authority. No paid services or new qualification workflows. Existing Pages publication retained until independent transport proven.
## 2. Mission Status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| FR-A | P0 | IMPLEMENTED | 4 | 15 paths + immutable Insight assets, 4/4 historical Chromium no reload, opt-in release digest; production endpoint pending |
| FR-B | P0 | IN_PROGRESS | 4 | Sections per-lane recovery, configurable poll, five distinct clocks; other datasets' policies pending |
| FR-C | P0 | IN_PROGRESS | 5 | Registered streaming endpoints and shared browser parser; actual 10/41 probe and Chromium execution pending, deployed resource proof pending |
| FR-D | P0 | IN_PROGRESS | 4 | 28/28 browser cases at prior checkpoint; selective updates and preserved lane epochs; new-head rerun pending |
| FR-E | P0 | IN_PROGRESS | 5 | 3157 smoke, 28/28 prior Chromium, new real publisher comparison; Netlify build leakage correction in progress |
## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | Explicit freshness mode no longer forced to GitHub by shared URL | yes |
| DEC-001 | decision | P0 | ACCEPTED | Preserve existing D1 legacy route but new Worker has no persistence | yes |
| RISK-001 | risk | P0 | INVESTIGATING | GitHub dispatch cannot recover total Actions outage | yes |
| RISK-002 | risk | P0 | INVESTIGATING | Real free-tier RSS latency/CPU and provider coverage unknown | yes |
| RISK-003 | risk | P0 | IMPLEMENTED | Partial live edition recovers only newer usable lanes with constituent ranking epoch preserved; exact-head validation pending | yes |
| IMP-001 | improvement | P0 | IMPLEMENTED | Immutable manifest and 15 paths; 4/4 data-only Chromium tests; live endpoint pending | yes |
| IMP-002 | improvement | P1 | IN_PROGRESS | Prior Chromium 28/28 and performance workflow success; exact p95 comparison and deployed falsifiers pending | yes |
| QST-001 | question | P0 | INVESTIGATING | Operator-managed Worker URL and scoped token not configured or deployed | yes |
## 4. Validation
Stage 3 candidate browser and build proof verified from actual CI logs, not deployed production. Local DNS to GitHub remains unavailable. Actual host RSS results verified from CI; Cloudflare runtime metrics not measured. CI job success is not itself evidence of fresh data.
## 5. Next consolidated work
1. FR-A: 15 registered paths and Insight immutable edition; prove unchanged JS hash after data-only update.
2. FR-B: five clocks, three policy modes across all applicable datasets, explicit settings.
3. FR-C: independently deployed relay, 41 registered source lanes budgeted, verify scheduler dispatch and outage retention; direct provider where supported.
4. FR-D: existing route-specific consumers, zero full-page refresh and single-flight.
5. FR-E: seven-hour interruption, 5 critical + 2 general browser falsifiers; compare p95 first usable content.
Concept note: https://docs.google.com/document/d/1oJl2AarlfxhUmslrp6M_ApZimxjCxZ4DhUm6IWfpFTc/edit

## Stage 3 — FR-A2 through FR-E2 integrated continuation
Parent coding checkpoint 694778655e828b1502d1cb11136f57f2c5c2b727; this commit includes regression tests and report. No merge.
- FR-A2: actual immutable Git public tree manifest, pin-by-commit paths, 15-path allowlist + Insight assets; no producer changes or data-rebuild dependency. Existing fallback remains; deployment not configured.
- FR-B2: independent supervisor reuses existing dataset recovery policy and trusted attempt logic; reads actual source clocks at one pinned revision. General UI clocks and all dataset mode controls not yet complete.
- FR-C2: real publisher engine retained, Worker free-tier deployment and quota proof remain unexecuted.
- FR-D2: selective active consumer subscriptions across Sections, Breaking, Weather, Insight, Civic, Offers, UpAhead, travel and common dataset hooks; no full reload on publication setting; data-revision keyed dataset acquisition. Verify route behavior in browser.
- FR-E2: previous smoke 3148 passed, 3 failed, 16 skipped; targeted correction for rolling real-source witnesses and retention test future-time assumption, no Insight engine changes. Actual old/new incident Git commits drive manifest tests and 4 additional existing browser scenarios; 28 total browser scenarios specified. Latest execution pending.
- Risks: optional manifest mode/config required; no Worker credentials or live deployment in this session; old/new whole-edition selection still may retain stale complete edition if live coverage incomplete. Market quote core not changed. No new certification infrastructure.
Next: inspect exact-head targeted tests and existing CI; actual Worker CPU/subrequests and source coverage; finish all route consumers + per-lane recovery; production data-only delivery proof and seven falsifiers.

## Stage 4 — observed results and production corrections
Prior exact candidate 462c83a: CI 49121655390, job 151104119013: 3151 pass/0 fail/16 skip, 28 recovery assertions; job 151105092999: 28/28 desktop/mobile browser scenarios, 4/4 historical data-only update with unchanged script URLs and timeOrigin. Performance workflow 49121655398 completed; numeric p95 artifact not extracted. Stage 4 candidate f95b879: CI 49126834500 job 151120450381, 16/16 freshness checks passed; actual publisher probe attempted 10/41 registered lanes (one per section), 10 successful HTTP responses, 10 subrequests of 20, wall 339.103 ms, host CPU 173.893 ms. Subsequent Breaking regression suite 59/60 due exact source whitespace assertion reason: 'interval'; corrected without weakening test. Latest HEAD rerun pending. New implementation: lane-specific source epochs and coverage preservation; bounded request/redirect/response budgets; operator-controlled independent release fingerprint; immutable Git blob health verification; five source-to-UI clocks for Sections. No core ranking algorithm changes, no deploy, no merge. Free-tier CPU is not proven; prefer compare streaming relay + existing browser parser rather than assuming Node CPU translates directly. Remaining five tasks: 1 exact-head CI and 28 browser rerun; 2 benchmark stream relay/browser parsing for 10 and 41 lanes; 3 actual free Worker resource/credentials and independent scheduler; 4 15-path clock/consumer coverage incl Market distinction; 5 seven end-to-end falsifiers and numeric p95. IR recommended due cumulative repository fetch volume; owner confirmation required.

## Stage 5 — R05 streaming comparison and release correction
Exact prior candidate 6ddd97b CI 49127218501: 3157 pass, 0 fail, 16 skip, 28/28 browser; Pages pass; Netlify negative-control failed (private identity/source revision in bundled JS). Root candidate: Vite optional-chain/whole environment expansion from newly added freshness settings. Initial optional property correction still failed at c849e26; final correction uses direct statically named build variables, without changing inspection. R05 production code extracts original parser and regional assembly into a shared generator core, preserving Node SHA-1 story IDs and SHA-256 canonical digests via synchronous and WebCrypto drivers. Bounded streaming routes accept registered IDs only and enforce redirect/body/time budgets. Browser worker is lazy, explicitly selected in settings, terminates on deadline, retains Git fallback. No new database or paid dependency. Same real XML bytes compared across drivers for 10 and 41 lanes through actual relay handler, CI 49128762919 advisory comparison step succeeded; numeric results not yet available while job running. Added actual desktop/mobile Chromium test with real publisher handler, worker launch, visible matching headline, unchanged document and screenshots. Current validation pending. No deployment or merge. RISK-004: stream mode uses up to 42 public Worker requests per 41-lane acquisition, versus one aggregate call; actual quota/CPU/latency comparison needed. ISS-002: Netlify public bundle negative-control exposure; correction committed, proof pending. DEC-002: keep both modes configurable and preserve legacy defaults until measured. IR recommendation remains subject to owner confirmation.
Next: exact-head CI/Netlify and 28 legacy + 2 real browser scenarios; real 10/41 coverage and identity parity; deployed free-tier CPU and daily request comparison; finish 15-path freshness policies; seven production falsifiers and p95.
### R05 actual host comparison (c849e26 CI 49128762919 / job 151126638919)
| Scope | Selected | Usable | Parsed parity | Wall | Host CPU | Parser elapsed |
|---|---:|---:|---:|---:|---:|---:|
| Aggregate | 10 | 9 | n/a | 1067.930 ms | 226.650 ms | n/a |
| Streaming | 10 | 9 | 9/9 | 3422.241 ms | 150.475 ms | Node 21.216 / WebCrypto 40.525 ms |
| Streaming | 41 | 35 | 36/36 | 4668.074 ms | 315.166 ms | Node 67.756 / WebCrypto 128.396 ms |
All 45 actually parsed RSS payloads and assembled canonical digests matched on shared source bytes. 10-stream delivered 353363 bytes; 41-stream delivered 1994687 bytes. 41 run: 5 HTTP failures, 1 empty parsed lane, usable coverage across all 10 sections. Successful-response subrequest receipts 9 and 38; failed requests omitted from those totals, so not total outbound count. This commit preserves CORS and count on failed responses and includes failed lanes in comparative assembly. The host comparisons ran sequentially with changing network conditions; not Cloudflare CPU or apples-to-apples end-to-end timing. Streaming host CPU 33.6% lower on the ten-lane sample, wall time 3.2× higher; do not select stream universally before actual deployed metrics. CI smoke failed lint on unused nowMs destructuring; fixed by underscore prefix. New exact-head run pending. Netlify direct env reference fix pending new negative-control result. 1697 additions / 488 deletions at dcee236 (including moved parser code); recommend independent review after owner approval. No merge/deployment.

## Stage 6 — R06 cache invalidation and real producer clocks
Prior exact HEAD 43a9b03 main job 151127911363: 3157 smoke passed, 16 skipped; 16 freshness + 60 Breaking tests passed; exact Netlify and Pages candidate builds passed. Actual repeat probe: aggregate 9/10 usable, 10 outbound, 909.370 ms wall, 158.028 ms host CPU; streaming 9/10 usable, 10 outbound, 348.911 ms wall, 135.561 ms host CPU; 41-stream 35/41 usable, 36 parsed parity, 43 outbound, 3543.229 ms wall, 251.800 ms CPU. 0 unknown subrequest receipts. Sequential timings vary substantially: no Cloudflare CPU inference. Chromium new streaming scenarios still running at start. Production: track per-path blob generations across manifests, invalidate inactive dataset cache by changed dependencies and root, single-flight edition queue by dependency generation, avoid stale pending cache writes; Sections and Breaking independent cache versions. All 15 actual source clock schema mappings, record selected transport clocks in session only, never synthesize UI application timestamp. Market quote engine not changed. Actual historical Git edition tests extend to cache dependency invalidation and all 15 source timestamps. Exact latest CI pending. No deployment or merge.

R05 exact-head browser job 151128842408 completed: 28/28 existing + 2/2 streaming Chromium; both 1366 and 390 widths launched real background worker, received ten genuine publisher feeds, matched source headline in UI, unchanged document origin, zero page errors. Candidate-level proof, not deployed Worker. R06 targeted recovery: actual per-lane timestamps select only overdue registered lanes; prior recovered usable live lanes can suppress redundant Hybrid acquisition until producer catches up. Scope constrained to operator's existing feed budget; full Live mode unchanged. Mixed ranking uses current core epoch if available, not a newly recovered regional epoch. Expected one World section under 41-feed plan = 5 publisher feeds vs 41; 6 streaming invocations vs 42, not yet executed as scoped live test. Added real registry scope and historical dependency/clock checks; CI pending. New risk: retained regional lane may require repeated recovery if all registered feeds fail; no artificial blockers. No production activation/merge.

## Stage 7 — review corrective implementation
IR-02: shared path registry and complete 15-path manifest validation on relay and browser, reject equal-clock conflicting revision conservatively; existing fallback remains. IR-03: scope before budget allocation, carry scope through stream authorization; IR-04: concurrent forced requests join an existing forced acquisition for same cache key/generation, first force still supersedes a routine request. Added historical incomplete/equal-clock and actual registry scope tests. No claim of full atomic Insight closure, deployed recovery, or 20-request browser proof. Exact-head CI pending. IR-01, IR-05, IR-06, IR-07 and cancellation remain open. No deployment or merge. Next: exact-head CI, actual consumer updates, independent trigger, all dataset clocks, seven falsifiers.
