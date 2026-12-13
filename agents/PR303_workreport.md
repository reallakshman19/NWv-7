# PR303 — Freshness independence R02
## 0. PR Mission Control
| Field | State |
|---|---|
| Mission | Decouple news delivery from deployment; recover missed scheduled acquisition |
| Source task | Owner-approved FR-A–E concept note |
| PR | #303 draft, open, no merge |
| Branch | feat/freshness-independent-delivery-r02 |
| Base | 9802813d025d68baaa05e15174076748f3f71e47 |
| Production checkpoint | a73c21fa2a6591d4592ff00569e7ab6798f73500 (report/test wiring commit follows) |
| Stage | 2 — integrated candidate |
| Last completed stage | Stage 1 — source review |
| Engineering status | IN_PROGRESS |
| Exact next action | Inspect final-head CI and real relay/browser execution; extend independent delivery to all consumers |
### Handover in 60 seconds
Sections policy is wired to the existing loader and shared settings. Stateless raw JSON relay, scoped cron dispatch and bounded publisher RSS endpoint are implemented but not deployed. Existing publication path and legacy behavior preserved. Highest risk: free-tier live acquisition, actual credentials/configuration, partial coverage, open-tab consumers. No merge.
## 1. Mission and Engineering Intent
Source evidence: Sections 9h01m gap, weather 7h04m and Breaking 5h38m. Preserve genuine source clocks, existing producer and editorial engines, GitHub sole persistent authority. No paid services or new qualification workflows. Existing Pages publication retained until independent transport proven.
## 2. Mission Status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| FR-A | P0 | IN_PROGRESS | 2 | 15 paths + immutable Insight asset allowlist, stateless raw transport; actual consumers/manifest migration pending |
| FR-B | P0 | IMPLEMENTED | 2 | Explicit Sections policy, core clock, monotonic coverage-aware selection |
| FR-C | P0 | IMPLEMENTED | 2 | Configurable overdue dispatcher and real RSS collector reuse; deployment and free-tier proof pending |
| FR-D | P0 | IN_PROGRESS | 2 | No reload on publication preference save; legacy/global Sections hidden-tab handling; other modules pending |
| FR-E | P0 | IN_PROGRESS | 2 | 10 decision and 6 supervisor assertions wired to existing CI; final-head CI and browser evidence pending |
## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | Explicit freshness mode no longer forced to GitHub by shared URL | yes |
| DEC-001 | decision | P0 | ACCEPTED | Preserve existing D1 legacy route but new Worker has no persistence | yes |
| RISK-001 | risk | P0 | INVESTIGATING | GitHub dispatch cannot recover total Actions outage | yes |
| RISK-002 | risk | P0 | INVESTIGATING | Real free-tier RSS latency/CPU and provider coverage unknown | yes |
| RISK-003 | risk | P0 | INVESTIGATING | Partial live edition cannot overwrite complete prior edition; per-lane recovery remains to be reconciled with ranking epoch | yes |
| IMP-001 | improvement | P0 | NOT_STARTED | Atomic independent data manifest and all consumer migration | yes |
| IMP-002 | improvement | P1 | NOT_STARTED | Full browser refresh/performance benchmark | yes |
| QST-001 | question | P0 | INVESTIGATING | Operator-managed Worker URL and scoped token not configured or deployed | yes |
## 4. Validation
No production browser, full build, or live external scheduler proof yet. Local network access to GitHub unavailable. Decision tests are deterministic inputs, not live-provider benchmarks. CI run history is not evidence of fresh data.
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
