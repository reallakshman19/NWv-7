# Insight freshness: exact 04:32 Muscat edition

The original private publisher was run at main commit
`177bc12e6e649decbb64fdb802248fcb9981ff9f` against the copied archived store,
sections input, and reader output. The pinned and live manifests matched
SHA-256 `1f1f1d4ec22f8e92daa7134a4b160fca1a64d71209f3d592436cb0c50ad78cfd`;
their cutoff was 2026-12-18 00:32:27.769 UTC. The 48-hour gate ran only
through `--cnie-freshness-shadow-output`, with
`--cnie-episode-publication 0`. Nothing was merged, deployed or published.

## Result

| Measure | Public baseline | Private gate |
| --- | ---: | ---: |
| Displayed slots | 10 | 10 |
| Asansol incident cards | 6 | 6 |
| Old market story | #1 | Excluded |
| Top-10 card IDs shared with baseline | 10 | 4 |
| Available briefing IDs | 119 | 119, identical |

The market anchor was **70.21 hours from the first archived ranking**;
the existing age penalty uses a different clock (71.7 hours from the last
recorded material event). The gate found no verified update for the market
anchor. It moved a newer Asansol rescue report to #1, admitted four newer
Asansol reports to replace four old ones, and left the issue occupying six
slots. The actual producer supplied **zero qualifying material-update
exceptions** on this edition, which is not evidence that ongoing stories
had no developments. Main input bytes and the normal reader's top-ten IDs
in order were unchanged. All 13 focused tests passed.

The gate solves the stale market headline on this edition, not duplicate
coverage. Before rollout, verify one-card incident consolidation with
source/angle custody and show that independently sourced fresh developments
can retain an ongoing issue without letting old copy renew its slot.
The current gate uses a bounded first-ranked archive clock; persistence
beyond archive retention is not verified.
