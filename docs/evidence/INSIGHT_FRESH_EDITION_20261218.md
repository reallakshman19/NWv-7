# Insight: 18 December published-edition replay

This is the first new reader since the 17 December 18:01 UTC edition used for
the earlier source-discovery receipt. The live Pages manifest and pinned
GitHub main commit `177bc12e6e649decbb64fdb802248fcb9981ff9f` matched byte for byte.
The cutoff was **2026-12-18 00:32:27.769 UTC (04:32 Muscat)**, and the SHA-256
was `1f1f1d4ec22f8e92daa7134a4b160fca1a64d71209f3d592436cb0c50ad78cfd`.

The discovery queries were derived from the latest published headlines.
They specified the place, event, year and source families, but did not supply
article URLs, outlet article IDs or release numbers. Each selected candidate
was fetched anew, hashed, and timestamped after the edition cutoff. This is
a distinct published-edition replay for the same known incident, not a blind
cross-incident accuracy study. The private producer was started from copied
inputs with incident publication disabled and separate output paths.

No public files, producer settings, Main ranks or Insights rollout were changed.
The private lane tests whether one incident can be supported by evidence and
receive a later update; it does not yet prove that all six live story cards
can be automatically folded into a ranked card without losing their coverage.

## Verified result

- Four searches returned 23 results; route normalization and deduplication
  yielded 14 candidate URLs. All 14 were fetched. Independent local-resident
  reporting qualified at search result 5; the second Ministry document did
  not establish an independent incident authority.
- The real private publisher produced **one unranked preview and one AP update**
  for Chinakuri No. 3. All six controls returned zero. The private intake
  cutoff was 2026-12-18 03:37:12.415 UTC (07:37 Muscat).
- The normal private run preserved all **119 briefing IDs**, all **10 ranked
  card IDs in order**, and the original Main data bytes. The pinned live
  edition has 81 issue groups and **six Asansol cards at slots 2, 3, 5, 7, 8, 10**.
- The 74 focused tests passed. No merge or deployment.

[Replay receipt](./insight-discovery/receipt-20261218.json) includes raw
capture hashes, queries, source selection results, controls and ranked IDs.
