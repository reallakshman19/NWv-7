# Insight mobile reader repair

## 0. PR Mission Control
Mission: owner screenshot 11 Dec 2026; compact mobile controls and continuous story scrolling.
Branch: fix/insight-mobile-reader-layout; PR pending; stage 1 investigation; next: scoped CSS and scroll restoration.

## 1. Mission and Engineering Intent
Keep six reading scopes and all filters; no editorial changes, no new gate. Source confirms generic button selector defeats mobile rule; 65vh inner list creates nested clipping. Screenshot rectangle runtime causality not yet confirmed.

## 2. Mission Status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Compact controls | P0 | INVESTIGATING | 1 | InsightBriefing.css |
| Nested clipping | P0 | INVESTIGATING | 1 | 65vh list |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | ACCEPTED | Mobile button cascade | Yes |
| ISS-002 | defect | P0 | ACCEPTED | Nested mobile list scrolling | Yes |
| QST-001 | question | P1 | INVESTIGATING | Exact runtime rectangle attribution | Yes |
