# Insight: interactive identifier comparison

Open a ranked briefing and expand **Compare identifiers · Venn diagram**, then choose another briefing from the same displayed edition or an alternate briefing. No second-detail request occurs before a selection. The comparison uses each exact anchor's own published evidence where available; explicit incident dates require a source-local named unit and calendar date, never a timestamp inferred from when the report was published. A headline-derived place or event earns only context evidence, marked as such. Missing and conflicting evidence are shown rather than scored as matching. Twelve slots are organized into Location, Who, What and When. Scope conflict is visible; comparison does not group, rank, change score weights, or invoke deduplication.

Context uses the approved linear publication-day factor: Day 1 100%, Day 14+ zero; explicit incident date weight does not decay. Publication day and coverage window are displayed at zero weight to avoid double-counting time. The Venn circles show counts and are not proportional.

## Actual browser replay

Latest available edition: 2026-12-17T12:59:27.219Z, 104 eligible briefings and 10 visible. Used original immutable published detail files. Opening the Asansol rescue briefing and selecting the trade-union briefing produced 12 slots, 3 shared, 1 shown only in A, 4 only in B, and 5 unevidenced on both sides. Some differing slots contribute to both A and B, so region counts do not sum to 12. Adjusted weight 1.84615 is a comparison score, not an accuracy estimate. The report-day distinction was not charged twice.

Linux Chromium at widths 1440, 390 and 320: keyboard disclosure, loaded only after selection, exact ranked-card order preserved, no top-level overflow or page errors. Five focused Node tests passed, lint and build passed. Run `node scripts/insight-story-first/identifier-venn-browser-replay.mjs public/newsdata/insight_story_first /tmp/venn-evidence` on the pinned edition with Playwright Chromium installed.

## Actively tested separate deduplication path

With the same archived edition, independently replayed the unresolved Asansol set. A generic facility/locality grammar improvement yielded 14 to 16 verified briefings and left five cards visible. A verified-member-only projection would have lifted unverified sibling briefings into the top 10, raising the count to six; that alternative was not added. The latest production-reader replay still has five cards. Remaining leads need exact publisher-version facility/unit/date custody or an authoritative occurrence reference. This PR neither deploys that grouping switch nor claims the duplicate problem is resolved.

The release guard awards six date points only when the facility type, name, unit and occurrence type agree. Calendar agreement without compatible incident scope remains visible and earns zero identity points. Added exact positive and three conflict checks. No grouping changed.
