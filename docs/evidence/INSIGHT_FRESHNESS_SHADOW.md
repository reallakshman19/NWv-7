# Insight: fresh headline on a verified continuation

Draft, isolated publisher replay only. No Main ranking, publication, scoring weights, scheduler, or deploy settings changed.

## Decision contract

1. A normal lead needs admission within 48 hours. This draft reads the earliest available rank observation for its canonical URL. Repeated observations do not advance the clock. Archive pruning and genuine rank re-entry still need persisted admission evidence.
2. A material change can qualify an expired issue for 24 hours only with unambiguous occurrence membership, distinct source groups, and exact as-of source spans on the same dated physical occurrence. No market moves, unsupported quantities, opinions, or unchanged republication earn a reset.
3. A distinct update with its own renderable briefing must lead, with its own priority if available. Keep the expired original as context. Do not add expired filler; existing display-issue grouping remains intact.

No shadow output is consumed by the live or personalized ranker.

## Replay

Copy the pinned edition's data/insight-story-first and public/newsdata (sections_latest.json and the insight_story_first directory) to a scratch directory. Pass the copies explicitly with --source, --store and --output, switch off --cnie-episode-publication, and set --cnie-freshness-shadow-output to a separate path. The command refuses repository publication paths. Run node --test tests/insight-freshness.test.mjs tests/insight-freshness-evidence.test.mjs for unit controls.

## Blind holdout

At 5643468cf330fa99b6c08470049262c52c8df4f8, cutoff 2026-12-17T16:10:53.037Z, Times of Oman article 180470 was published 03:47:24Z and ingested 05:48:59.859Z. It did not appear in any archived Main rank observation, but appeared in nine briefing membership lists. The current original reports progress at a ventilation checkpoint; the frozen excerpt omits that development and its exact dated unit binding. The report also lacks a separate renderable briefing in this edition. Do not backdate contemporary source text to create an automatic positive.

The controlled tests separately exercise a materialized unranked update with its own priority. A release still needs exact intake evidence, a blind unranked positive, rendering in standard and personalized views, and persistent admission clocks.

## Isolated publisher result

On that exact archive: 103 source briefings, ten baseline and ten shadow
cards; the Dec 15 market recap removed in shadow; zero automatic verified
update receipts. Main was byte-invariant and the standard publisher still
emitted the original ten ranked story IDs. The unranked archived update did
not surface. This is not a fix for the remaining duplicate incident groups.
