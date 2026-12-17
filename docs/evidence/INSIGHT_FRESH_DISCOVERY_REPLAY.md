# Insight: edition-seeded source discovery replay

The public Insight manifest and GitHub main were independently fetched. Main
had newer civic data commits, but neither the live Insight manifest nor the
ranked section input had advanced since the earlier reader replay. The latest
verified reader cutoff was 2026-12-17 18:01:38.649 UTC (22:01 Muscat);
the live manifest SHA-256 was
`66e45c490df54cf7c0d801b04ca4a777d8deec69ecc14ae4e3391df2a076e578`.
This is a **new source-discovery run against the latest available edition**,
not validation of a later published edition.

## Discovery

Find the ranked mine-explosion cohort and extract the most frequent proper
place name from those card titles. The cohort provided *Asansol*; the year came
from its edition timestamp. Run the four topic-and-provider searches in
[search-results.json](./insight-discovery/search-results.json) through a hosted
search tool, not a production NWv-7 dependency. No article URLs, PIB release
numbers or facility/unit names were supplied as seed criteria. The saved search
result list records ranked URLs (not article content). The benchmark
normalizes English document routes and the publisher's full-story variant,
then deduplicates by URL. It bounds the number of candidates from each known
source adapter and fetches their exact visible public HTML.

[Candidate normalizer](./insight-discovery/select-candidates.py) and
[candidate replay](./insight-discovery/replay-candidate-selection.mjs) accept
recorded search/capture lists. Capture each resulting URL with a size/time
bound, record filename, actual `observedAt` and SHA-256 under its provider group,
and supply the capture directory to the replay script as its argument. The
replay checks each file hash, tests possible role assignments against the real
source adapter and emits a private publisher manifest only if all accepted
candidates resolve to one scope. Then run the private publisher CLI as in the
[original intake proof](./INSIGHT_CHINAKURI_PRIVATE_INTAKE.md).
 
Source-specific HTML extraction is still a limitation. The test does not claim
that any new provider, appraisal article or multilingual page can seed an
incident. Nor does it turn hosted search into automatic production acquisition.

## Result

Four queries found 14 distinct, in-scope candidate URLs after route
normalization and deduplication: two PIB documents, nine Indian Express
articles, two AP articles and one derivative. All 14 were recaptured. The
qualified set was not selected by search order: the independent article was
result 13, behind four English articles that did not provide the required
locally scoped residents account for this adapter. The qualified set contained
one mine unit and date. A different release from the same issuer did not seed
a card. The dated capture window became visible only in the private intake,
with an intake cutoff of 19:35:43.594 UTC.

The real pinned publisher produced **one unranked Chinakuri preview**, with
one AP update attached and all six rejection controls returning zero.
All 106 briefing IDs and the order of the ten ranked cards were preserved.
The live published manifest was checked again after the replay and matched the
input exactly. Live Insight still had six Asansol cards. Nothing was merged,
deployed, backdated or written to Main. [Evidence receipt](./insight-discovery/receipt.json)
includes the discovery decisions, source clocks and hashes, and publisher result.
