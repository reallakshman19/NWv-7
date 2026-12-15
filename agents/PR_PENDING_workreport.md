# Insight refresh resilience R01

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Restore automatic Insight updates without app rebuild dependency |
| Source | Owner approved RCA, 15 Dec 2026 |
| Branch | fix/insight-refresh-resilience-r01 |
| Base | main |
| PR | Pending |
| Stage | 1 — initialized |
| Engineering status | INVESTIGATING |
| Exact next action | Implement independent wake/recovery and delivery |

### Handover in 60 seconds
Scheduled Insight runs averaged 16.4h against 3h intent. Main rank lags publication; V1.1a lacks auto revalidation and bundles stale data. Preserve current intelligence, GitHub storage and genuine source clocks. No merge without Approved.

## 1. Mission and engineering intent
Independent acquisition, ranking synchronization, coherent GitHub publication and browser delivery. Preserve Main ranking, source dates, existing content on outages. No paid service or database.

## 2. Mission status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| R01-R04 | P0 | IN_PROGRESS | 1 | RCA |
| R05 | P0 | NOT_STARTED | 3 | Actual refresh replays |

## 3. Engineering item register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | INVESTIGATING | Missed schedules | yes |
| ISS-002 | defect | P0 | INVESTIGATING | Rank lag | yes |
| ISS-003 | defect | P0 | INVESTIGATING | Stale managed fallback | yes |
| ISS-004 | defect | P0 | INVESTIGATING | Missing visible refresh | yes |
| RISK-001 | risk | P0 | INVESTIGATING | Live relay not verified | yes |
