# Insight mobile reader repair — PR #292

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Owner screenshot: compact mobile controls; remove clipping / blank area |
| PR | https://github.com/reallakshman19/NWv-7/pull/292 |
| Branch | fix/insight-mobile-reader-layout |
| Base | 09ff43a9fe128c326f2209948223fc9cebf21b7f |
| Production HEAD | e5fa2551aabd738cf058623524285fdc737af511 |
| PR status | Draft open, not merged |
| Current stage | Stage 4 runtime RCA and correction |
| Last completed stage | Stage 1 investigation |
| Engineering status | Runtime first run 30/35; corrected candidate pending retest |
| Exact next action | Inspect latest exact-head Chromium screenshots and per-check outcomes |

Handover in 60 seconds: compact lane and filter CSS implemented; list max-height removed for mobile; restore actual scroll owner on article back. Screenshot rectangle causal attribution still needs browser reproduction. Local Chromium navigation blocked; actual candidate workflow running. No mocks, no additional gate. Desktop list retains scroll behavior.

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

## 6. Stage 3 — Owner-requested user walkthrough and image credit
Owner feedback: remove visible “Image supplied by The Hindu International” prose and perform actual Chromium walkthrough as a user; prior source-only assessment insufficient.
DEC-002: Insight-only photo credit now an absolute-positioned information icon with accessible publisher name and original publisher link, including distinct related-coverage attribution. Home photo caption untouched. No caption row or duplicated source prose. Production commits 5a24109 and 26ae4c7; existing Chromium assertions updated in 1acc810.
ISS-003: prior test workflow skipped this repair branch. Reuse existing advisory ins-ui-evidence workflow (cf4b301), no new gate; walk compiled application with actual archived publication, no interception or mocked data. Script 626b6ad: 320/360/390/430/1280 CSS px; record entry, ten story scroll samples with hit-testing, story open/back restoration, six scopes, filters, reading options, diagnostics, photo credit, viewport/error checks. Screenshots and per-check JSON; failures recorded individually. Browser freezes only publication clock as existing workflow does, not a live deployed test.
Direct Playwright Chromium navigation to owner URL from local environment failed ERR_BLOCKED_BY_ADMINISTRATOR; git and curl cannot resolve GitHub. No local actual UI audit claim. Actual candidate workflow https://github.com/reallakshman19/NWv-7/actions/runs/48765565505 was running at report update; npm ci and publication checks passed, browser install in progress, walkthrough not executed yet. Exact production + audit head cf4b3017492a75f53809fe7a11a72394ec2ad8d2. No merge. Status IMPLEMENTED, actual browser verification pending. Next five tasks remain the earlier five browser-oriented tasks; add source-icon and no-prose observation to filter/diagnostic interactions. No further UI conclusions until actual observed measurements.

## 7. Stage 4 — actual user audit and corrective work
Exact first audited head cf4b3017492a75f53809fe7a11a72394ec2ad8d2, run 48765565505. Actual 30/35 checks; C1/C2/C4/C5/G2 5/5 each, C3 1/5, G1 4/5. Ten real cards per width (40 mobile and 10 desktop); no hit-test obstruction, no horizontal overflow in observed states. All four mobile return positions displaced +496/+463/+478/+478 px. Separate wider browser matrix 0/4 complete: detached dynamic image nodes, after six views captured per width; do not infer actual product image failure from test termination. 20 walkthrough screenshots visually inspected: opening reader starts midway; 320px splits button labels; no comparable blank rectangle in observed candidate list. Exact evidence zip SHA256 2635d6cd578ebc1d5f975c769f7c21f70f80d219084baeffe364a9ef3033ab69, Drive https://drive.google.com/file/d/1guVPPBI8Z9EcxidhBya9NcnbcC4GO6mD/view . Original screenshots also uploaded, hashes/links in concept note.
ISS-004 P0: observed mobile open/back displacement. Candidate captures full scroll chain and original clicked card viewport anchor; layout effect plus two frames, explicit reader top only on user selection, no automatic reset on edition refresh. ISS-005 P1: narrow word break, scoped control sizing. ISS-006 P1: image probe fails on intentionally hidden desktop selected image or disappearing publisher candidate. Probe only visible figures, bounded retries and churn evidence; decoded real attribution still required. New production head e5fa2551; modified audit C3 additionally measures heading in viewport and captures returned position. Audit revisions c4c30ba and 685e9c7. No additional qualification gate; no merge. Corrected candidate not yet independently validated.
Onboard-IR source-first files agents/onboard-ir/PR292/{CONCEPT_NOTE,STAGE1_COLD_PROMPT,STAGE2_SOLUTION_PROMPT,ROADMAP}.md. Prepared, not dispatched, no Stage1 return or independent acceptance. Cold reviewer receives only concept/original screenshots/baseline and Stage1; withhold candidate details until recorded native return.
Next: exact corrected-head Chromium, inspect 24+ screenshots, resolve any remaining open/back/320px issues, validate 5 critical/2 general falsifiers, then reconcile desktop/5 adjacent tabs; owner decides merge.
