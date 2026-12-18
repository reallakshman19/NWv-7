# Private ranking replay: two Times of Oman leads

Two publisher articles were admitted to this counterfactual only, using
the source-scoped proof generated from their captured HTML and corroborated
against the independent incident authority. Their original publication,
archive cutoff and prospective observation were not substituted for one
another. Neither prospective capture verifies the historical full article
body. No verified material update or freshness renewal was injected.

| Replay | Two target leads | Recovery report |
| --- | --- | --- |
| Pinned 04:32 edition | Two separate cards, slots 2 and 5 | Own card |
| Display-boundary grouping, expiry not applied | One card, slot 2 | Original slot 5 detail accessible as its verified alternate |
| Same prospective clock: freshness only | One card, slot 3 in this diagnostic | Own card; older lead aged out |
| Same prospective clock: freshness plus display-boundary grouping | Same ten ranked card IDs as the freshness-only run | Slot 3 lead; the older report remains accessible as verified history |

The older report first appeared in the retained ranking on 15 December
11:59:42 UTC, roughly 65 hours before the actual source observation. The
recovery report was still within 48 hours. The reduction from two cards to
one at that observation clock is **not** an extra deduplication gain:
freshness alone removed the older ranked card.

## Regression exposed and avoided

Reassigning two candidate issue-group IDs before ranking allowed an
unverified legacy sibling to reappear in the top ten and displaced an
unrelated card, even though freshness had already removed the old lead.
Grouping at the display boundary instead keeps all original candidate
groups intact and preserves the same-clock ten IDs. It still presents the
two verified source reports together without renewing or promoting
the older report.

Both selected detail files were fetched from the pinned GitHub archive
and matched their content-addressed filenames and original report IDs.
The recovery detail retained its original publisher URL, headline, and
four angle contributions. The replay verifies those data paths, not a
browser click in the production UI. All 119 archive briefings remained
intact and Main's input hash did not change. Sixteen exact/negative
contract tests passed. The live manifest still matched the pinned hash;
no merge, deployment or publication.

[Replay and custody receipt](./INSIGHT_TIMES_OMAN_RANK_REPLAY_20261218.json).
