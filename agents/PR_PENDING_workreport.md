# Independent dual-repository Insight publication

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Host V1.1a independent producer execution in NWv-7 Actions |
| Source | Owner: publish data in both repositories, V1.1a Actions disabled |
| PR | Pending |
| Branch | feat/parallel-v11a-insight-publisher |
| Base | 091f1f6131599041b6355c5d6c89b6bae9c61b43 |
| Current HEAD | Initial report |
| PR status | Draft pending |
| Current stage | 1 — design |
| Last completed stage | 1 — source inspection |
| Engineering status | Existing NWv-7 publisher intact; V1.1a native producer currently needs its own Actions |
| Exact next action | Add separate NWv-7 workflow for target code execution and scoped target publication |

### Handover in 60 seconds
Existing NWv-7 Insight Refresh already publishes native evidence and independently generated LSIE. V1.1a main 9cba44a3 has independent scripts and own native publication; PR16 28a03623 extends history recovery. Owner wants execution hosted in NWv-7, not shared generated intelligence. Source raw input only; use target main producer code and target ledger. Separate workflow on main; no PR credentials; target secret configured by owner. No merge without Approved.

## 1. Mission and engineering intent
Use common raw acquisition, independent computation, independent Git storage. Preserve existing NWv-7 collector and publication. Cross-repository worker reads only original acquisition paths and writes only target-owned Insight data paths. No Netlify scheduler, paid API, foreign generated fallback or source code writes.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Architecture | P0 | ACCEPTED | 1 | Owner instruction |
| Existing NWv-7 publisher | P0 | VALIDATED | 1 | source inspection |
| Independent V1.1a runner | P0 | IN_PROGRESS | 2 | implementation |
| Cross-repo authorization | P0 | INVESTIGATING | 2 | target token configuration |
| Live dual publication | P0 | NOT_STARTED | 3 | actual workflow execution needed |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | Defect | P0 | ACCEPTED | V1.1a Actions required to update its intelligence | yes |
| DEC-001 | Decision | P0 | ACCEPTED | Independent target producer executed from source workflow | yes |
| RISK-001 | Risk | P0 | INVESTIGATING | Target credential not yet configured or verified | yes |
| RISK-002 | Risk | P0 | INVESTIGATING | Cross-repo input clock may be older than existing target publication | yes |
