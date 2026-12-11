# Insight — Top 50 authority, Top 10 multi-angle stories

## 0. PR Mission Control
| Item | Value |
|---|---|
| Mission | Curate up to 10 genuinely multi-angle stories from Top Stories first 50 |
| Source | Owner concept 2026-12-11; revised no-core-change plan |
| PR | Pending |
| Branch | feat/insight-top50-top10-authority |
| Base | 8fde60c6016b2675e7a25a4cffe5702cca97c40e |
| HEAD | Initial report commit |
| Status | IN_PROGRESS |
| Stage | 1 — integration |
| Last completed | Architecture audit |
| Engineering | Not yet validated |
| Next | Integrate existing ranker and evidence |

### Handover in 60 seconds
Maintain Main behavior; no Top Stories core changes. Use one authority and reuse existing Insight evidence. No merge without Owner approval. Highest risk: exact occurrence matching across feed editions.

## 1. Mission and Engineering Intent
Insight is a ranked subset of Top Stories, not an independent feed. Preserve existing reader layout, source evidence, chronology and ranking algorithms. No artificial fill, no unrelated parent stories, no invented source data.

## 2. Mission Status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| R01 shared ranking | P0 | IN_PROGRESS | 1 | Pending |
| R02 occurrence identity | P0 | NOT_STARTED | 1 | Pending |
| R03 angle selection | P0 | NOT_STARTED | 1 | Pending |
| R04 historical evidence | P0 | NOT_STARTED | 1 | Pending |
| R05 reader and host integration | P1 | NOT_STARTED | 1 | Pending |

## 3. Engineering Item Register
| ID | Type | Severity | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | Defect | P0 | ACCEPTED | Insight ranks independently | Yes |
| ISS-002 | Defect | P0 | ACCEPTED | Average angle count admits single-angle stories | Yes |
| RISK-001 | Risk | P0 | INVESTIGATING | Cross-feed story identity | Yes |
| DEC-001 | Decision | P0 | ACCEPTED | Preserve Top Stories core and Main display | Yes |

## 4. Validation
Five critical and two general falsifiers planned. Independent real-news annotation and browser validation remain pending.
