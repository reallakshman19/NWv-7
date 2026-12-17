# Insight presentation partition correction

Status: prevents one regression; does not certify switch activation.

The resolver used to replace group IDs for individual verified briefings. A group containing unresolved or conflicting rows could split into multiple cards. A ranked pool is now coarsened only when **every** briefing in each participating legacy group is independently assigned to one verified episode and at least two whole groups participate. Unresolved or conflicting membership retains the original group and its alternate briefings. Verified row identity and presentation acceptance are reported separately.

## Same-edition production publisher test

Source snapshot: `46d26475996149834b995255a278e942205b5023`; manifest blob `9933798683a3d0b342c46b856b4b8a1d085987e3`; reader clock `1797486539859`. All comparisons use the same source clock and store, with independent temporary working copies. The legacy stage and projection were compared using exact briefing IDs and published groups. The guard candidate was emitted by the production reader, not just a test adapter.

| Configuration | Briefings | Issue groups | Legacy groups split | Asansol cards in Top 10 |
| --- | ---: | ---: | ---: | ---: |
| Published / switch off | 101 | 71 | 0 | 6 |
| Previous switch on | 101 | 72 | 5 | 7 |
| Draft guard, switch on | 101 | 71 | 0 | 6 |

The guard emitted `source-supported`: 17 source-verified briefings, three verified episodes, five legacy groups held, and zero legacy groups promoted in this edition. No briefing IDs, order, rank anchors, source member links or content-addressed details changed. The Top 10 order matched publication. The unrelated Pakistan mining group was not joined. The two UN/Syria reports stayed separate.

Historical archived replay `2487422a3203b2b500a74a7252b83fec2be0807c` using its recorded relationship adapter (not full publisher): 5 cards mapped to 4 guarded groups. The previous one-group finding does not carry through this guard. No claimed rollout success.

## Reproduce

From the same source checkout, copy each initial store and reader output to independent temporary directories. Execute `scripts/publish_insight_story_first_reader.mjs` once for each switch value, passing separate `--store` and `--output` paths and the same `--source` directory. Use `--cnie-episode-publication 0` and `--cnie-episode-publication 1` respectively. Then run:

```sh
node scripts/news-intelligence/check-insight-presentation-partitions.mjs /path/to/off /path/to/on
node --test scripts/test_insight_incident_authority.mjs tests/cnie-parent-incident.test.mjs
```

The check rejects missing or fallback authority, edition drift, lost or reordered custody, split legacy groups and a total issue-count increase. Passing it is not a recall or deployment check.

## Remaining work

The one-card goal is not achieved. Short or empty RSS leads and generic headlines can leave the physical facility and occurrence date unbound. Existing classified source overlap is useful for discovery, not proof. A primary verification source for the occurrence is the [Ministry of Coal release](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=2&reg=48); it was not injected into the tested source store or used to modify outputs. The next resolver test needs source-bound facility/unit/date evidence, held-out stories from the same location, evolving updates and competing incidents, plus both pinned edition regressions. Do not enable production on the strength of the partition guard alone.

### Source date hardening and coverage limit

The complete seven-group census for the 101-briefing edition contains **25 unique ranked anchors**, each matching its own single rank anchor. Those 25 are the expanded review set, not 25 adjudicated matches. The as-of source store had all 25 original rows. Using their stored headline and lead, the extractor found a parent mention for 15, the named facility for four, an explicit unit for one, and a bound calendar date with explicit year for none. The new date and facility-first rules did not change the census counts. The external ministry release corroborates one facility, unit and incident date, but its metadata was not injected into publisher data.

The date guard vetoes merges when the retained source evidence explicitly dates different occurrences. A publication date, a later response date, a date without a year, and an ambiguous reference to multiple facilities cannot supply this witness. Date agreement alone does not authorize a merge. Five additional tests cover positive syntax, same-unit different-day conflicts, multi-incident references, date non-inference and incompatible evidence in a complete triangle. All 20 focused tests passed. The historical multi-event [Reuters report](https://www.reuters.com/world/india/least-50-remain-trapped-indian-coal-mine-after-sunday-explosion-2026-12-15/) was not present at its exact URL in the retrieved snapshot; use it as a separately sourced mixed-event negative, not a claimed production replay.

The full revised publisher replay emitted source-supported results with zero legacy splits and all original briefing details, ranks and source links intact on both source editions: 101 briefings / 71 groups at `46d2647`, and 96 briefings / 68 groups (from 69 legacy groups) at `5c2ee8d`. Both still have six Asansol Top 10 cards. Do not treat these guard tests as one-card acceptance.
