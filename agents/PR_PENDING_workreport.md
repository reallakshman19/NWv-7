# R01 — Common dataset publication

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Eliminate inconsistent concurrent Git publication paths |
| Source | Owner refresh incident / R00 reconciliation |
| PR | PENDING |
| Branch | fix/shared-dataset-publication-r01 |
| Base commit | 42362a137a3417dbb6ded7d58d3557e1c28315f1 |
| Current HEAD | Stage 1 report initialization |
| PR status | Not opened |
| Current stage | 1 — engineering findings |
| Last completed stage | R00 inventory |
| Engineering status | ACCEPTED |
| Validation status | NOT_STARTED |
| Current blocker | None to coding; live verification pending |
| Exact next action | Implement shared transaction; replace 12 callers and run real Git tests |

### Handover in 60 seconds
33 workflow definitions inspected; 12 explicit Main writers, 7 direct push, 2 single rebase, 3 retries. Two observed non-fast-forward failures. Prior PR #270 handled Sections only; #274 handled missed Sections cycles. No frontend rewrite; retain existing collectors, eligibility and Pages receipts. Highest risk: same dataset overlap and scheduler failure. No production change yet. Never assume newer data reaches the browser from green workflow alone.

## 1. Mission and Engineering Intent
Parallel acquisition must produce atomic, scoped, auditable Git transactions without dropping unrelated data, forcing Main, or overwriting concurrently changed owned paths. Retain all 12 producer implementations and public/private boundaries. Non-goals: new cache, database, release gate or UI. R02 covers independent scheduling and deployed browser proof.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Shared publisher | Critical | ACCEPTED | 1 | R00 |
| 12 integrations | Critical | ACCEPTED | 1 | workflow inventory |
| Real Git tests | Critical | NOT_STARTED | 2 | C1/C2/C3/G1/G2 |
| Scheduler / browser | Critical | DEFERRED | R02 | live gap unresolved |

## 3. Engineering Item Register
| ID | Type | Severity | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | Defect | Critical | ACCEPTED | Seven direct pushes | Yes |
| ISS-002 | Defect | High | ACCEPTED | Two single rebases | Yes |
| ISS-003 | Defect | High | ACCEPTED | Three inconsistent retries | Yes |
| ISS-004 | Defect | High | ACCEPTED | Shallow clone reconciliation | Yes |
| ISS-005 | Defect | High | DEFERRED | Sections-only catch-up | R02 |
| RISK-001 | Risk | Critical | ACCEPTED | Same-dataset overwrite / multi-file integrity | Yes |
| RISK-002 | Risk | High | DEFERRED | Common scheduler outage | R02 |
| DEC-001 | Decision | High | ACCEPTED | Reuse existing producers and readers | Yes |
| DEC-002 | Decision | High | ACCEPTED | Market no scheduled publisher preserved | Yes |
| DEC-003 | Decision | High | ACCEPTED | Observability branch independent | Yes |

### Root cause and intended implementation
Insight and Retail Offers rejected at push on Dec 9 because Main advanced. Use original acquisition base and full owned pathspec, compare exact remote bytes, replay only unrelated changes in an isolated index, retry ordinary non-force push, report overlap rather than overwrite. Preserve commit messages and provenance. Treat same-scope overlap as requiring fresh acquisition (not an invented success). Source timestamps and producer validation remain unchanged.

### Planned falsifiers
C1 12 concurrent real writers; C2 older overlapping candidate cannot overwrite; C3 interrupted/failed push then retry; G1 exact group bytes, unrelated updates and deletion; G2 one failed writer cannot prevent others. Live hosted workflow/Pages/browser proof is separate, not claimed.
