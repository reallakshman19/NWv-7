# Insight mobile reader repair — PR #292

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Owner screenshot: compact mobile controls; remove clipping / blank area |
| PR | https://github.com/reallakshman19/NWv-7/pull/292 |
| Branch | fix/insight-mobile-reader-layout |
| Base | 09ff43a9fe128c326f2209948223fc9cebf21b7f |
| Production HEAD | b84aedb37a5c10974bf2d3df2764e4b344eed465 |
| PR status | Draft open, not merged |
| Current stage | Stage 2 implementation / source verification |
| Last completed stage | Stage 1 investigation |
| Engineering status | IMPLEMENTED; runtime not yet validated |
| Exact next action | Build exact candidate and run actual mobile browser journeys |

Handover in 60 seconds: compact lane and filter CSS implemented; list max-height removed for mobile; restore actual scroll owner on article back. Screenshot rectangle causal attribution still needs browser reproduction. Local sandbox has Chromium but cannot resolve github.com; no runnable repository checkout. No mocks, no additional gate. Desktop list retains scroll behavior.

## 1. Mission and Engineering Intent
Give readers usable mobile controls and continuous editorial content, without changing the news engine. All six scopes, four filters, reading options and diagnostic access retained. Changes limited to Insight CSS and reader navigation. Desktop typography untouched. Alternative of merely shrinking text rejected because nested scrolling would remain.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Compact controls | P0 | IMPLEMENTED | 2 | CSS commit f1e28e1 |
| Nested clipping | P0 | IMPLEMENTED | 2 | CSS commit f1e28e1 |
| Scroll restoration | P0 | IMPLEMENTED | 2 | JSX commit b84aedb |
| Source checks | P0 | VALIDATED | 2 | 7/7 static assertions |
| Actual browser and screenshot | P0 | NOT_STARTED | 3 | No executable checkout |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | Mobile cascade specificity | Yes |
| ISS-002 | defect | P0 | IMPLEMENTED | Nested 65vh list | Yes |
| QST-001 | question | P1 | INVESTIGATING | Exact rectangle runtime attribution | Yes |
| DEC-001 | decision | P0 | IMPLEMENTED | Preserve six scopes in 3×2 layout | Yes |
| RISK-001 | risk | P1 | ACCEPTED | Mobile runtime / browser back restoration unverified | Yes |

## 4. Validation
Static checks executed against branch content: C1 specific selector, C2 six scopes/grid/wrap, C3 uncapped visible list, C4 scroll owner restoration and related navigation, C5 closed diagnostics height and retained details, G1 desktop list and typography, G2 four filter bindings. 7/7 source assertions passed; not browser evidence.

## 5. Next five tasks
1. Actual viewport tests at 320, 360, 390, 430 CSS px: 4 widths, all six lanes.
2. Reproduce rectangle and scroll 10 stories at 3 widths; verify no blank overlay or clipping.
3. Open/back and related story navigation, 5 journeys.
4. Exercise all 4 filters, reading options and diagnostics, 6 interactions.
5. Desktop 1280px and 5 unrelated tabs; review exact-head CI and request owner approval before merge.

Status: implemented, source-checked, browser validation pending, not merged.
