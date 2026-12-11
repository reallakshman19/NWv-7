# PR294 — completion of owner-approved PR293 image credit
## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Complete the missing symbol-only Insight image source correction |
| Source | Owner final image-credit request and Approved merge PR293 |
| PR | 294, follow-up to already merged 293 |
| Branch | fix/insight-credit-post293 |
| Base | d7a1d73823af2b93ebadde0ff7735e5de49f4948 |
| Production HEAD | 1f3683bfe34a1081d6b7e814d1c3edd774c97eb1 |
| Advisory test workflow HEAD | c9e6897a157e2858ed877a813d8d590af22fe65f |
| Stage | Final merge reconciliation |
| Engineering status | IMPLEMENTED; exact new candidate runtime pending |
| Next | Inspect actual Chromium and CI; reconcile approved correction and production deployment |

Handover: PR293 merged at 293691f899350bff9d5bfe8c1b5d5e247bd3c333 (2026-12-11 15:22:42 UTC). It omitted the three later symbol-only correction files. Main old StoryPhoto blob 0832817c89882aa767b2349a539f140fe6f60605; candidate corrected blob 390bbf38e7147e28fbbf59be2515255540640fd7. Prior deployment 48812836176 succeeded, live receipt 15/15 public files matched. Direct public live page could not be opened by web tool. Candidate contains only exact owner-requested photo source UI changes (same three files approved in prior conversation), plus existing advisory workflow branch scope. No changes to editorial algorithms, image recovery, data, other tabs. No automatic merge.
## 1. Mission and Engineering Intent
Remove prose from Insight; keep accessible actual supplier attribution, source link and related-report distinction. Preserve non-Insight captions. No new runtime gate, mock, or source inference.
## 2. Mission Status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| PR293 merge/deployment | P0 | VALIDATED | 1 | merge SHA and Pages receipt |
| Missing final image correction | P0 | IMPLEMENTED | 2 | 3 exact carried files |
| Browser and CI | P0 | IN_PROGRESS | 2 | existing advisory reader workflow |
| Corrected live deployment | P0 | NOT_STARTED | 3 | PR294 not merged |
## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | PR293 merged before final symbol-only image fix | Yes |
| DEC-001 | decision | P0 | ACCEPTED | New branch on current main, carry only three exact files; existing workflow scope | Yes |
| RISK-001 | risk | P1 | INVESTIGATING | Runtime icon placement, source link and photo coverage pending actual Chromium | Yes |
## 4. Verification
Prior PR293 production verification: CI successful, 24/24 Chromium checks and 20/20 falsifiers. 90 stories/229 associations. Prior deployment receipt 15/15. Static seven checks on carried files: C1 no visible prose, C2 source link, C3 accessible attribution, C4 nonlink fallback, C5 no extra caption row, G1 non-Insight preserved, G2 browser assertions updated. No claim of new runtime pass until log inspected.
## 5. Next five
1. Inspect actual 24 Chromium checks and 20 observations, 2. Reconcile full CI and exact candidate, 3. Complete approved correction merge, 4. Verify public Pages receipt and live asset, 5. Smoke 10 stories across four widths and compare 30 story briefings where available. Independent editorial accuracy remains outstanding; unrelated to photo fix.
Status: IMPLEMENTED. PR294 open. No new gate.
