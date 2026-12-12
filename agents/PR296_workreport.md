# PR296 workreport — NWv7 Insight five-day R02

## 0. PR Mission Control
| Field | Current state |
|---|---|
| Mission | INS-5D01–05: current Top50 to up to Top10 multi-angle, five-day continuity, simplified reader |
| Source | [Original Owner R02 roadmap](https://docs.google.com/document/d/12YmClfBqI98ZGHtAdesIj2HyfiI4VYEwUD7J09Xo2ks/edit) |
| PR | [#296 draft](https://github.com/reallakshman19/NWv-7/pull/296) |
| Branch | feat/insight-five-day-r02 |
| Base | 11a0b7f00b044dc98bfbe821d1c2195b2fb8bc33 |
| Tested production HEAD | 18b572227f1c63f84efc184f8954cb264ee0aad0 |
| Current HEAD | Documentation-only follow-on to tested production HEAD; resolve branch ref for exact document commit |
| PR status | OPEN DRAFT; NOT MERGED |
| Current stage | Stage 3 author validation and IR handover |
| Last completed stage | Stage 2 implementation and PR creation; first candidate and revised production candidate tested |
| Engineering status | PARTIAL: custody/reader validated; semantic uniqueness contradicted and recall incomplete |
| Exact next action | Freeze cold IR Stage 1 return; continue targeted semantic identity/false-negative work, no new gates |

Handover in 60 seconds: 120h archive separate from 48h hot acquisition; actual observed Top50 ranks cached by profile, published reference ranks labelled at producer clock. 11 controls plus 2 hidden facets removed. Existing ranking core untouched. Final replay 44+21+1+1 checks and 15 browser journeys pass. Most important defect: two early cards same leadership transition; direct recall 40.625%, zero exact-URL historical rank overlap. Do not claim complete intelligence or merge. 

## 1. Mission and Engineering Intent
Current rank order is authoritative; archive supplies source-grounded angles and developments, not a second significance ranking. Preserve original clocks and source links; unknown coverage remains unknown. Existing GitHub publication and registry; no database or paid API, no mocks, no extra release gates, configurable reader options via Settings. Explicit non-goals: redesign Top Stories ranking, force fill 10 cards, silently reconstruct user/device ranks. Existing large SettingsPage only integration change; new modules modular. Basic hygiene initialized before edits without separate confirmation to honor direct proceed. No merge.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| INS-5D01 120h custody | P0 | IMPLEMENTED | 3 | 5 source replay editions, 88 positions, 4/5 rolling buckets; publisher end-to-end not measured |
| INS-5D02 association | P0 | IN_PROGRESS | 3 | 792 retained records in final registry; 26 TP, 38 FN, duplicate surviving |
| INS-5D03 temporal angles | P0 | IMPLEMENTED | 3 | source contributions retained; independent 300 clauses/15 developments not completed |
| INS-5D04 reader | P1 | VALIDATED | 3 | 15/15 Chromium journeys, 0 page errors; Settings persistence/focus/theme not exhaustively tested |
| INS-5D05 replay | P1 | IMPLEMENTED | 3 | five source editions and three pinned replay/browser; actual live/hybrid/producer integration and accuracy outstanding |
| Onboard IR | P1 | DONE | 3 | prompts and concept saved; actual reviewer not dispatched/no frozen return |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| DEC-001 | decision | P0 | DONE | separate history from active retention | yes |
| DEC-002 | decision | P0 | DONE | observed ranks vs explicitly labelled snapshot-reference ranks; profile compatibility | yes |
| ISS-001 | defect | P0 | INVESTIGATING | direct recall 26/64, thread graph 9/22; typed 0/22 | yes |
| ISS-002 | defect | P0 | ACCEPTED | same leadership transition represented by two distinct early parent IDs; existing F5 only detects duplicate IDs | yes |
| IMP-001 | improvement | P0 | NOT_STARTED | source-grounded cross-day identity match beyond canonical URL; current exact overlap 0 | next |
| RISK-001 | risk | P1 | INVESTIGATING | only 4 buckets in final replay because source times irregular; missing edition honest | yes |
| RISK-002 | risk | P1 | INVESTIGATING | publisher budget, fresh/profile cold start and Settings roundtrip not demonstrated | yes |
| RISK-003 | risk | P0 | ACCEPTED | author tests not independent; no actual cold reviewer yet | yes |

## 4. Executed evidence
[Ranked run 48925989836](https://github.com/reallakshman19/NWv-7/actions/runs/48925989836), job 150476479189, successful individually verified steps. Focused 44/44 includes five critical and two general new tests; pinned 21/21; five-day 1/1; annotated 1/1; build and 15/15 Chromium (390,1024,1440), 0 page errors. [CI run](https://github.com/reallakshman19/NWv-7/actions/runs/48925989881) lint/unit/build passed, unrelated weather browser last seen in progress. D: inaccessible; actual Linux Chromium. 
Five-day rank reference counts 15/14/22/15/22 = 88. Buckets 1/2/2/3/4. Exact ranked URL overlap zero throughout. Final registry 1131 records, 792 retained, 1151 archived observations. Duration 5.406 s summed five replay compute times. Selected stories 2/1/4 = 7/30 capacity, same as baseline; semantic duplicate means distinct-story yield lower in early edition. Direct precision 26/26=100% on existing observed labels; recall 26/64=40.625%. Not independent. No actual five-day end-to-end story accuracy claim.
F1 current rank boundary/order; F2 repeated publisher/claim; F3 related-only/transitive witness; F4 source contribution retention; F5 rolling expiry/missing buckets; G1 shared Main authority invariance; G2 UI list controls absent and real reader journeys. All seven added checks passed; semantic duplicate is surviving error and limits F5 uniqueness/identity claim. Full independent negative controls pending.
 
## 5. IR package
- Stage 1 COLD: https://docs.google.com/document/d/1ZIMoi5-yaRpSdHp0ulf9L4am6YsDQfK5YxvuwmzvX3Q/edit
- Stage 2 WITHHOLD until Stage 1: https://docs.google.com/document/d/1uENb1AH9N8cQMUHH9i2K3vbKAsHpL6VoGXWgnv9ghHs/edit
- Updated concept note R03: https://docs.google.com/document/d/1xNs6AFpQhK_OR6et3C5E5aOPZizbngGMEUS-oqF-U7w/edit
- Original roadmap R02: https://docs.google.com/document/d/12YmClfBqI98ZGHtAdesIj2HyfiI4VYEwUD7J09Xo2ks/edit
No reviewer named or receipt; do not claim independence. Stage 1 only original baseline/input and owner intent; do not open this report until Stage 1 frozen. Source bytes public GitHub exact commits; reader must verify actual receipt.

## 6. Next five production tasks — reconciled
1. Semantic story identity: fix confirmed early duplicate; review 38 false negatives and 13 graph misses; 120+ labelled pairs; prefer scoped entity/action/object witnesses over fuzzy topic merge.
2. Temporal rank matching: match 88 existing reference positions across 5 source editions; preserve unknown when no evidence; compare 150+ current candidates across replay. Prefer original scoped report identities over fabricated past ranks.
3. Clause/development intelligence: 300 clauses, 15 changes, 20 stories; target ≥90% precision and ≥80% recall independently; do not count mere same-family republication.
4. Reader end-to-end: 5 journeys x 3 widths, Settings roundtrip, focus and light/dark; prefer single reader, no extra filters.
5. Publisher/live efficiency: 5 daily source editions, 3 pinned editions, live/hybrid/hosted when accessible; 120h expiry, interrupted publication, payload/latency against baseline. Reuse existing workflow, no extra gates.

## Status
IN_PROGRESS overall; source custody and UI delivered, semantic intelligence still incomplete. No merge; no independent verdict claimed.
