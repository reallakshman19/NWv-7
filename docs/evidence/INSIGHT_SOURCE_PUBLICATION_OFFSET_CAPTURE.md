# Publisher-local clock custody

Draft collector only. The exact public article version can retain its structured numeric `datePublished` timestamp verbatim, its parsed offset and local day, and its epoch time alongside the existing source-version key, page digest, and true observation time. The clock stands alone even when no incident is identified. No offsets are made up for old UTC-only archives. A missing, invalid, contradictory, or version-mismatched clock is not accepted. Source edits and receipts observed after a replay cutoff are not backdated. `dateModified` is not a substitute. Any weekday inferred from these clocks still remains unbound and receives no automatic date weight. The generic UpAhead extractor and reader rankings are unchanged.

## Local tests and real shadow

**46 tests passed**, including exact clock/copy custody, two disagreeing clock representations, missing-offset cases, as-of replay, and the retained weekday controls.

The latest published archive available for this run was still `82479b01538f466731826e397d1621b870980f30`, cutoff `2026-12-17T12:59:27.219Z`, 104 briefings. No newer published edition was available. Six exact archived DT Next originals were included in a read-only same-bytes comparison: baseline retained **0** source clock receipts, draft retained **4**; **2** sources were unavailable. Both produced the **same one unbound Sunday candidate**. **Zero** new receipts were eligible at the old cutoff.

| Original archived report | Declared clock retained | Observation UTC | Publisher-page SHA-256 |
|---|---|---|---|
| [Rescue operations](https://www.dtnext.in/news/national/bengal-coal-mine-blast-53-workers-remain-trapped-toxic-gas-hamper-rescue-operations) | 2026-12-14T09:26:50+05:30 | 2026-12-17T14:40:32.891Z | `b9ddb361beee0398489dc2bcb46c1179e25efa612add641b61bffe9d56443172` |
| [Initial explosion report](https://www.dtnext.in/news/national/explosion-in-bengal-coal-mine-leaves-several-workers-injured) | 2026-12-13T22:40:46+05:30 | 2026-12-17T14:40:33.336Z | `bc1141d2a996a259e0e362048555990bf96ed1e4e9d4daf7ae1fa64a890e7f34` |
| [Investigation update](https://www.dtnext.in/news/national/third-accused-arrested-in-connection-with-bengal-mine-blast) | 2026-12-17T10:47:24+05:30 | 2026-12-17T14:40:33.750Z | `cc2177a105da9d83330518cabc0e1cfee15b8b19ea69467f07f1ad1e4407cdce` |
| [Family response report](https://www.dtnext.in/news/national/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay) | 2026-12-14T16:44:15+05:30 | 2026-12-17T14:40:34.109Z | `703ca32cba76239aa4c2f7c63b4eec5a4ad55cb0cf578c2a61224f1a274568d5` |

Local CLI: `node scripts/news-intelligence/capture-publication-clock-ledger.mjs archive-reports.json clock-receipt.json www.dtnext.in dtnext.in`. Inputs are exact archive report versions plus edition `referenceMs`; use a new private scratch output file. The file includes provenance and hashed evidence, not source bodies or live score updates. The producer's shadow exposes only a count of eligible clocks. A genuinely fresh snapshot is still required for a forward-only capture check.
