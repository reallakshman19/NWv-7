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
| Current stage | 7 — R06 deployment configuration integration |
| Last completed stage | Stage 1, production integration and local transaction tests |
| Engineering status | IMPLEMENTED |
| Validation status | Local 5/5; hosted CI and live browser NOT_RUN |
| Current blocker | None to coding; live verification pending |
| Exact next action | Inspect R05/R06 exact-head CI and configure neutral endpoint before activating consumer role |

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

## 6. R02-B / R03 — runner utilization reconciliation
Previous exact head c590a1062bba09b4bd57062c4622230a788615b7. NWv-7 R02-A CI 13/13, actual Git 5/5 and recovery 7/7, real RSS, Weather and Windows D-drive browser passed; deployment intentionally skipped on PR. V1.1a registered workflows active but no new runs since 03:56 UTC. Diagnostic read-only historical Netlify public-release job 147694411738 (run 48127506060) rerun accepted, queued with no job at check. Browser connector timed out; account billing/settings not accessible. No billing/visibility change. Cause not proven.

DEC-004: retain all twelve scheduled collector intervals (216 theoretical starts/day). Move seven repeated separate software-test jobs to PR, code push and non-Main manual test runs. Preserve existing success prerequisite on code push; on actual scheduled/manual/catch-up runs allow intentional skipped software suite only, not a failed/cancelled suite. Retain actual source validation, publication ownership, optional mirror configuration, and exact trusted Sections completion predicate on the writing job. Existing probe still requires PR software suite. Seven schedules account for 48 avoided preflight job starts/day at nominal frequency, plus variable Sections catch-up jobs; not measured billing savings. Existing 12 production collectors, recovery, Pages and Netlify remain unchanged. No new workflow or paid service. Code is a resource optimization, not a cure for a repository-wide Actions stop. Private compute minimum even at one minute per collector is 6,480 min/30 days, beyond a 3,000-min Pro allowance if all runs execute. Consider single public-data acquisition authority or owner-operated runner (no private source disclosure) after owner confirms policy and actual usage. Added R03 static integration assertions and updated historical static test assumptions. Final exact-head CI and production browser proof pending.

ISS-006: first R03 NWv-7 CI found one historical Buzz static job-guard assertion expecting the previous single-line syntax (run 48322744093, job 148369420992). Reconciled assertion with the new folded condition, including cancelled-state exclusion, successful/intentional skipped prerequisite and exact Main/non-PR predicates. Actual Netlify hook, dataset staging and runtime checks unchanged. First R03 hosted common publication and recovery regression steps passed. Recheck all on new exact head; no merge.

## 7. R04 — shared acquisition authority
Owner authorized single public-data acquisition. Existing publicationUrls utility reused; six previously hardwired consumers (Breaking, Insight, Buzz, Weather, Travel and Economy) added; existing Sections, Civic, Retail, Up Ahead, Newspaper plus derived readers respect selected source. Fifteen exact reader-facing public asset paths; optional Cloudflare mirror remains diagnostic only. Runtime Advanced > Shared data publication setting scoped to app mount, optional neutral build-time base, HTTPS-only root; no compiled repository/owner identity. Local bundled fallback, original domain validators and source times retained; newest validated candidate selected for direct shared reads. Existing Pages receipt expands from 5 to 15 exact assets. DATA_ACQUISITION_MODE=consumer suppresses 12 writers and recovery dispatch, preserves PR software tests, never changes Main from non-Main Travel runs. No owner/account settings were changed. Mode is intentionally not automatically enabled: deployed client source must be configured and verified; repository Actions settings/runner unavailable via connector, no default public origin embedded to preserve existing identity policy. Shared mode UI preference is per browser; deployment-wide neutral endpoint/build configuration remains a separate activation decision. The direct GitHub public project URL may be entered by owner in browser settings; the browser necessarily contacts that origin. Local DNS cannot access deployed Pages. Tests added to existing CI using real HTTP loopback, real committed data bytes and deterministic negative controls; hosted browser, actual shared data activation and 24 deployed cases pending. R03 previous NW exact revision latest 12 success, 1 in progress at last check; first R03 failure resolved. No new paid service, storage, or merge.

## 8. R05 — browser and deployment-scope verification
R04 NWv-7 exact candidate fab3ef7 completed 17/17 hosted workflows; V1.1a exact candidate 7e9b4fe no Actions, external Netlify preview successful. Both production Pages URLs and Netlify preview unreachable from local runtime; no deployed browser claim. ISS-007 confirmed code-level origin-wide service-worker cache collision: use registration scope as cache namespace and only clean caches within own scope; preserve legacy unscoped caches rather than delete sibling caches; dev unregister only its own registration. R05 adds 24 checks (2 mounts x 2 widths x 6 stages) to existing browser job, real compiled build and 15 actual committed JSON assets over HTTP/HTTPS socket servers, temporary local TLS certificate, no fabricated positive provider data. Explicit HTTP outage and local fallback replay; actual settings UI, manual refresh, no document reload, recovery, source clear, scoped cache keys. This is two mounts of each repository's build, not two live deployments. Existing app settings unrelated to shared root retain their existing storage scope. CI pending; no production role or billing settings changed. R06 deployment activation not yet performed.

## 9. R05-B — real browser result and correction
NWv-7 exact R05 HEAD 81bd85f3cdd8fc487b20296eeab3da5257a42027: run 48328611765 job 148392726989 executed all 24 scenarios; 16 passed, 8 failed. Four config/cache isolation, four shared-only Home and all 15 receipt checks, four actual HTTP 503 fallbacks and four independent-source restores passed. Four manual refresh and four recovery tests never clicked the action: exact accessible name mismatch. ISS-008: refresh icon was included in accessible name. Local real Chromium isolated exact HTML reproduction before aria-hidden: locator count 0, accessibility name '🔄Refresh Now'; after: locator count 1, name 'Refresh Now'. Correct production decorative icon semantics, retain exact test locator and actual action, assert enabled after selecting World, capture accessibility snapshot and screenshot on failure. Do not interpret interaction timeout as proven refresh handler failure or claim the handler fixed until full rerun. Exact prior hosted Git transactions 5/5, recovery/shared-publication suite 15/15, build, Weather Chromium and Windows D-drive route checks passed. V1.1a still no Actions, current external Netlify preview success is not browser proof. No merge, production role or account setting changes.

## 10. R06 — deployment integration
Pages job now forwards repository variable VITE_SHARED_PUBLICATION_BASE_URL and computes deterministic release input from tracked build trees and effective VITE configuration. Source-only, public-data-only, activation/change/rollback of configured shared root trigger existing receipt reconciliation. Unrelated agent-report commits and runner metadata do not trigger rebuild. Existing public identity policy is preserved: invalid or identity-bearing configured roots produce an advisory warning and use local source, rather than cause release failure. Public receipt contains digest, not environment values. Existing Pages test entry imports five new real-Git falsifier tests; no new scheduled runner. Prior R05-B NW unit/build completed successfully, corrected browser job was running at R06 start. V1.1a remains without Actions runs. No merge, actual endpoint, repository role or account changes. Neutral public root not provided; direct historical project URL is only suitable for explicit per-browser configuration under existing public identity policy. Deployment-wide activation and actual live receipt verification remain unfinished.
