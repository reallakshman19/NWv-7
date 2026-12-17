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
