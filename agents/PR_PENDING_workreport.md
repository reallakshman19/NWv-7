# Insight reader presentation

## 0. PR Mission Control
| Item | Value |
|---|---|
| Mission | Restore source-backed photographs and reader-friendly language without changing intelligence |
| Source task | Owner screenshots, 2026-12-13 |
| PR | Pending |
| Branch | fix/insight-reader-media-language |
| Base | b95fc4a68ba3901ff714a52c5a3724f9efb44eca |
| Current HEAD | report initialization |
| PR status | pending |
| Current stage | 1 |
| Engineering status | investigated |
| Exact next action | presentation-only patch |

Handover in 60 seconds: 9/10 published stories have null image URLs. Story-first renderer bypasses shared StoryPhoto and exposes technical strings. Highest risk: wrong-article photo. Recover only exact article media from existing archive; retain raw evidence.

## 1. Mission and Engineering Intent
Reader-first news layout, with provenance and original source text. No change to ranking, membership, claim inference, milestones, thresholds, acquisition, or Main. No new runtime requests or NLP.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Media RCA | P0 | VALIDATED | 1 | published manifest 1/10 with image URL |
| Rendering and language | P0 | IN_PROGRESS | 1 | shared StoryPhoto exists |
| Replay and browser | P0 | NOT_STARTED | 1 | pending |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | ACCEPTED | Historical media lost | yes |
| ISS-002 | defect | P0 | ACCEPTED | Shared renderer bypassed | yes |
| ISS-003 | defect | P0 | ACCEPTED | Technical repeated evidence | yes |
| RISK-001 | risk | P0 | INVESTIGATING | Misattributed image | yes |
| DEC-001 | decision | P0 | ACCEPTED | Presentation-only projection | yes |
