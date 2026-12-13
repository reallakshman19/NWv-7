# PR300 — Insight presentation only
## 0. PR Mission Control
| Item | Value |
|---|---|
| Mission | Restore source-backed photographs and reader-friendly wording |
| Source | Owner screenshots 181010/181011, 2026-12-13 |
| PR | [#300](https://github.com/reallakshman19/NWv-7/pull/300) |
| Branch | fix/insight-reader-media-language |
| Base | b95fc4a68ba3901ff714a52c5a3724f9efb44eca |
| Production code HEAD | d52f30ee26091cfd785c0310ca33e7bfa3c0ba0c |
| PR status | Draft; unmerged |
| Current stage | 2 — implementation and verification |
| Last completed stage | 1 — source/manifest audit |
| Engineering status | Implementation committed; archive metadata replay done; browser/producer execution pending |
| Exact next action | Run seven targeted tests and inspect actual candidate publication and browser |

Handover in 60 seconds: 9/10 baseline images missing; 18 historical snapshots yielded 7/10 exact anchor photo candidates, including Times of Oman. Highest risk remains media delivery and attribution. Shared StoryPhoto now wired; article-level archive projection independent of ranks and membership. No browser or full producer replay claimed. New CI runs observed; no merge authorization.

## 1. Mission and Engineering Intent
News-reader presentation, not a story intelligence rebuild. Use existing photo candidates and recovery; exact anchor media only. Source dates, headline wording and evidence retained. Group repeated presentation labels without changing logical comparisons. No changes to source admission, ranking, membership, claim inference, milestones, preferences, or Main. No new browser data requests, paid service, or qualification gate.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Baseline audit | P0 | VALIDATED | 1 | 10 stories, 1 image URL |
| Archive metadata replay | P0 | VALIDATED | 2 | 18 real editions; 7 exact anchors with candidate URLs; no decode |
| Photo rendering | P0 | IMPLEMENTED | 2 | StoryPhoto via InsightReaderMedia in list and detail |
| Archive projection | P0 | IMPLEMENTED | 2 | Existing snapshot reads, isolated media map |
| Reader wording | P0 | IMPLEMENTED | 2 | Dated groups, expandable original pairs, descriptive source links |
| Targeted falsifiers | P0 | IMPLEMENTED | 2 | Seven real-source test cases added; execution not claimed |
| Full app/browser | P0 | NOT_STARTED | 2 | Local git network unavailable; CI in progress |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | IMPLEMENTED | Historical image loss | yes |
| ISS-002 | defect | P0 | IMPLEMENTED | Reader bypassed shared photo renderer | yes |
| ISS-003 | defect | P0 | IMPLEMENTED | Raw stages and repetitive evidence labels | yes |
| RISK-001 | risk | P0 | INVESTIGATING | Actual delivery and correct publisher attribution | yes |
| DEC-001 | decision | P0 | ACCEPTED | Separate presentation-only archive projection, no logic changes | yes |
| DEBT-001 | debt | P1 | ACCEPTED | Three exact anchors have no image candidate in the 18 sampled editions; text-only remains valid | yes |

## Source evidence
Owner screenshots copied to [NWv7 shared folder](https://drive.google.com/drive/folders/1s5-YAH_fwxCnGEv_KqHBvmttTENpE4j0): [181010](https://drive.google.com/file/d/15jF_8iT8wLpno4WBqGQVVvPkxu-WX_2X/view), [181011](https://drive.google.com/file/d/1fuWuFpcoOlWMPxk8rpSr2NnU3RqQX6nI/view).
Exact match samples: Times of Oman 6fa28343; NDTV Gujarat 9053e0e5; Hindu dargah cfaae794; NDTV US-Israel a4c4f290; NDTV Canada cfaae794; BBC ed50f8a4; Hindu Modi tour 9053e0e5. Archive metadata independent replay used direct URL matching; no publisher requests/decode performed. Initial replay with invalid URL parser rejected before repeating with 10 distinct validated anchor keys.

## Next production batch
1. Run 7 real-source media falsifiers plus existing reader tests (against complete app).
2. Regenerate candidate publication using all 18 archived editions; compare 10 story IDs and all ranked evidence, excluding presentation metadata.
3. Inspect 10 cards plus 10 details across 360/390/768/1280 widths, including preferences and alternate views.
4. Decode real photos, record all failures; compare first paint and image loads to Main/old Insight (no new browser fetches).
5. Check all 3 milestone pairs and 11 relationship links from screenshot story; retain original evidence and review PR for owner approval.
Status: draft, not merged, not deployed by assistant; build/browser validation pending.