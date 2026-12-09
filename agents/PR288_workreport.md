# R01 — Common dataset publication

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Eliminate inconsistent concurrent Git publication paths |
| Source | Owner refresh incident / R00 reconciliation |
| PR | #288 (draft) |
| Branch | fix/shared-dataset-publication-r01 |
| Base commit | 42362a137a3417dbb6ded7d58d3557e1c28315f1 |
| Current HEAD | Production implementation 041670e1e7751184af15227f5c66e4276eb687ba; subsequent report-only commit |
| PR status | Draft OPEN; no merge |
| Current stage | 3 — R02-A acquisition recovery implementation |
| Last completed stage | Stage 1, production integration and local transaction tests |
| Engineering status | IMPLEMENTED |
| Validation status | Local 5/5; hosted CI and live browser NOT_RUN |
| Current blocker | None to coding; live verification pending |
| Exact next action | Validate R02-A exact head, investigate scheduler-wide outage, prove live publication/browser |

### Handover in 60 seconds
33 workflow definitions inspected; 12 explicit Main writers, 7 direct push, 2 single rebase, 3 retries. Two observed non-fast-forward failures. Prior PR #270 handled Sections only; #274 handled missed Sections cycles. No frontend rewrite; retain existing collectors, eligibility and Pages receipts. Highest risk: same dataset overlap and scheduler failure. All 12 producer workflow callers now use the same publisher on this branch. Never assume newer data reaches the browser from green workflow alone.

## 1. Mission and Engineering Intent
Parallel acquisition must produce atomic, scoped, auditable Git transactions without dropping unrelated data, forcing Main, or overwriting concurrently changed owned paths. Retain all 12 producer implementations and public/private boundaries. Non-goals: new cache, database, release gate or UI. R02 covers independent scheduling and deployed browser proof.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Shared publisher | Critical | IMPLEMENTED | 2 | 66-line shared script |
| 12 integrations | Critical | IMPLEMENTED | 2 | 12 caller changes |
| Real Git tests | Critical | VALIDATED | 2 | Local 5/5; exact script/test blobs verified |
| Scheduler / browser | Critical | IN_PROGRESS | R02 | common recovery implemented; hosted dispatch and browser pending |

## 3. Engineering Item Register
| ID | Type | Severity | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | Defect | Critical | IMPLEMENTED | Seven direct pushes | Yes |
| ISS-002 | Defect | High | IMPLEMENTED | Two single rebases | Yes |
| ISS-003 | Defect | High | IMPLEMENTED | Three inconsistent retries | Yes |
| ISS-004 | Defect | High | IMPLEMENTED | Shallow clone reconciliation | Yes |
| ISS-005 | Defect | High | IMPLEMENTED | Sections-only catch-up | R02 |
| RISK-001 | Risk | Critical | IMPLEMENTED | Same-dataset overwrite / multi-file integrity | Yes |
| RISK-002 | Risk | High | DEFERRED | Common scheduler outage | R02 |
| DEC-001 | Decision | High | ACCEPTED | Reuse existing producers and readers | Yes |
| DEC-002 | Decision | High | ACCEPTED | Market no scheduled publisher preserved | Yes |
| DEC-003 | Decision | High | ACCEPTED | Observability branch independent | Yes |

### Root cause and intended implementation
Insight and Retail Offers rejected at push on Dec 9 because Main advanced. Use original acquisition base and full owned pathspec, compare exact remote bytes, replay only unrelated changes in an isolated index, retry ordinary non-force push, report overlap rather than overwrite. Preserve commit messages and provenance. Treat same-scope overlap as requiring fresh acquisition (not an invented success). Source timestamps and producer validation remain unchanged.

### Planned falsifiers
C1 12 concurrent real writers; C2 older overlapping candidate cannot overwrite; C3 interrupted/failed push then retry; G1 exact group bytes, unrelated updates and deletion; G2 one failed writer cannot prevent others. Live hosted workflow/Pages/browser proof is separate, not claimed.

## 4. Stage 2 — implementation and PR metadata
PR #288; branch fix/shared-dataset-publication-r01; base 42362a137a3417dbb6ded7d58d3557e1c28315f1; production code head 041670e1e7751184af15227f5c66e4276eb687ba. Renamed the initial report to agents/PR288_workreport.md. No merge requested or performed.

All twelve explicit Main writers retain acquisition, staging, validation, original commit messages and artifact handling. Their independent pushes/rebases are replaced with scripts/publish_data_commit.sh. Complete dataset pathspecs (including Insight archival deletions and Sections public/docs copies) are declared at the call site. Shared publisher blob 3e21a13336c63d48793c6dac72ef61e7e6885d46; regression test blob f99441dc73393de6957a02388b32b42718959606. Both match the tested local files. Retry budget and delay are configurable through repository Actions variables DATA_PUBLISH_ATTEMPTS and DATA_PUBLISH_RETRY_SECONDS; operational fallbacks 16 attempts and 1 second.

### Local validation (real Git, not live collectors)
- C1: 12 simultaneous shallow-clone writers preserve 12 updates and 13 total commits.
- C2: overlapping unchanged companion file prevents an older candidate from replacing the dataset group; return 75 requires re-acquisition.
- C3: unavailable remote exhausts retries; restoration allows same candidate publication and repeated request detects already-present bytes.
- G1: atomic group addition/update/deletion, unrelated commit preservation, Sections provenance trailer, clean caller working tree.
- G2: invalid out-of-scope candidate cannot publish; healthy independent candidate still succeeds.
- Bash syntax and 5 Python integration tests passed locally in 2.582 s. Hosted CI not yet proven; source acquisition, missed-schedule recovery and deployed Pages/browser freshness are R02. Local test inputs are synthetic dataset contents, but Git transport and transactions are real.

### Remaining risks / follow-up
RISK-002: GitHub scheduler-wide interruption and automatic re-acquisition after overlap/retry exhaustion remain open. A conservative owned-group conflict intentionally returns a retriable failure, rather than inferring semantic freshness from Git commit timestamps. Operational recovery must catch this in R02. No force push, new data store or new release qualification workflow. No D-drive or live Chromium evidence in R01.

## 5. R02-A — acquisition recovery
R01 baseline 048b21a877f24f995975e800dbcf8f6add9c7b64. Exact-head R01 13/13 workflows success, CI transaction test and Chromium Weather steps executed.
Shared config lists 12 existing producers with explicit intervals, stale timestamps, both Civic cities and four Travel cities, and optional mirror policy. Recovery uses latest Main snapshots plus same-repository Main run history, dispatches only existing workflows with fresh Main, isolates per-producer errors, suppresses active-run duplicates and cooldown hot loops. The existing independent observability-history scheduled/manual Main runner executes recovery as a bounded advisory step, without adding a runner or changing Pages. Its trusted Main job has Actions write permission solely to dispatch existing workflows. No PR build is granted this permission. Existing Sections-specific recovery retained, not relied upon for other domains. No new scheduler workflow or storage; GitHub-wide event outage still not solved. No live dispatch during PR. Policy tests wired into existing CI; actual hosted execution pending. R02-B live browser not run (local DNS cannot reach deployed URLs).
R02-A design reconciliation: repository visibility differs (V1.1a private; NWv-7 public). The private repository has no new Actions run despite active registered workflows and successful external checks. Account execution/budget restrictions remain a hypothesis, not a proven cause. Avoid adding two scheduled runner jobs: existing 12 producer schedules imply 216 theoretical starts per day before extra builds or checks. Reuse the existing history runner; no additional scheduled job, no new service, no privacy change. Recover after scheduler resumes; a GitHub-wide execution stop still requires external diagnosis. R01 local transaction suite rerun 5/5, exact blob match. R02 initial decision test groups 5/5; final integration and policy changes to be checked against exact candidate head.
