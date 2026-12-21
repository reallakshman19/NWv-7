# Owner-local market verifier

Run on the authorized machine, preferably with egress disabled. Use Python 3.11+ and the repository’s installed Node, Vite and Playwright tooling. The Python reader uses the standard library and derives its expectations independently of the app. It reads exact selected files, verifies their original and decoded byte receipts, then checks a declared source profile and selected rows. The CLI prints case statuses and permitted aggregates. Keep the control packet and any comparison artifacts local.

## Input packet

Create a separate local JSON packet using `unavailable-plan.json` as the starting point. Give `scope_root` as an absolute path to an authorized local directory and list each exact, relative `path` in `files`. A file’s evidence ID is opaque. The reader rejects path escapes, symlinks, junctions and, on Windows, remote drives. It reads flat single-member ZIPs in memory and never expands them to disk. Files and decoded members are bounded to 16 MiB each.

For each received file supply these fields.

| Field | Required entry |
|---|---|
| `profile`, `provider` | `UDIFF_CM_FINAL` with NSE or BSE, `AMFI_NAVALL` with AMFI, or `LISTING_DIRECTORY` with NSE or BSE |
| `report_date`, `timezone`, `currency`, `encoding` | ISO day, `Asia/Kolkata`, `INR`, and `utf-8` or `utf-8-sig`. Set the packet’s `as_of` cutoff separately. |
| `schema_reference` | The applicable field master or official source revision. Capture finality and correction evidence with the custody record. |
| `original`, `decoded` | Each has exact `bytes` and lowercase `sha256`. Include `decoded.member`, the exact ZIP member or uncompressed file basename. |
| `custody` | `reference`, `method`, `acquired_at` with UTC offset, `origin` as `REPORTED` or `REVIEWER_WITNESSED`, and `classification` as `HELD_OUT` or `DEVELOPMENT_REPLAY` |
| `permissions` | A local `reference` and explicit booleans `inspect`, `local_compare`, `ephemeral_browser` and `share_aggregate` for the operations authorized |

Directory packets also declare `columns` with exact source labels for `code`, `name`, `isin` and optional `series`, plus `directory_scope` as `EQUITY`, `ETF` or `UNCLASSIFIED`. Counts describe that file and the supported subset. Exchange eligibility covers STK cash rows with positive OHLC and the NSE EQ series. A missing volume remains null. AMFI keeps payout/growth and reinvestment ISINs in their declared roles. The reader uses source row start lines, including blank lines or fund headings in the ordinal. A hash check establishes byte identity. The origin field preserves the reviewer’s custody declaration.

## Verification and comparison

```powershell
python -B scripts/market-verifier/verify_market.py verify path/to/private-packet.json
```

A file can pass its local byte and profile checks while app comparison remains `NOT_RUN`. Preselect each observation with `id`, `file`, `kind: "OBSERVATION"`, `ordinal`, `date` and exact `identity`. Use `kind: "RECEIPT"` for receipt checks. A separately obtained app result can be entered in a local JSON artifact with `version: 1` and `cases` keyed by case ID. The packet’s optional `observed` object selects this artifact by relative `path`, `bytes`, `sha256` and an explicit inspection grant. The comparison reads exact source identity, date, original and decoded digests, and values. Retain the comparison artifact only under the source permission. Code inspection without app observations leaves dependent checks pending.

- For a receipt comparison provide `file`, `provider`, `profile`, `report_date`, `original_sha256`, `decoded_sha256`, `currency` and `counts` with `received`, `eligible`, `invalid`, `excluded`, and `duplicates`.
- For an observation provide `file`, `ordinal`, `identity`, `date`, `profile`, `currency`, `original_sha256`, `decoded_sha256`, and `values`. Exchange values use `open`, `high`, `low`, `close`, `previousClose`, `volume`. NAV uses `nav`. Directory observations use `{}`. Compare decimals exactly with published precision. Set `compare_lexical: true` on the case to require the original lexical fields as well. Exchange identity uses `venue`, `code`, `series`, `security_id`, `isin`. NAV uses `venue`, `code`, `primary_isin`, `reinvestment_isin` and source plan/option fields when present. Directory identity uses `venue`, `code`, `series`, `isin`, `classification`.
- Set `expected_state` before viewing the app result when the case checks a specific app state, then include `state` in its observation or receipt.

The naming/profile references are the [NSE UDiFF catalogue index](https://betanseapi.nseindia.com/static/resources/forms-formats-members), [SEBI UDiFF guidance published by BSE](https://www.bseindia.com/downloads1/Annexure_A_SEBI_guidance_document_having_the_UDiFF_Standards_for_Generation_and_Implementation.pdf#page=7), and [AMFI NAV reports](https://www.amfiindia.com/net-asset-value/nav-download). Confirm the applicable revision and permissions for each original.

## Matched history queries

Add a `benchmark` object with the exact `files` IDs, `identity`, ISO `from` and `to`, and a `workload_reference` describing the representative data and the preregistered query. Select one authorized final report version per venue and date. The runner verifies all proposed input bytes and expects a nonempty selected series before opening Chromium.

```powershell
node scripts/market-verifier/benchmark.mjs --manifest path/to/private-packet.json
```

Use `--chromium-executable` to select an installed Chromium when Playwright’s bundled browser is unavailable. The ephemeral browser imports only the approved files into an isolated profile. A loopback server supplies the compiled production history-store code and measurement page. Original bytes travel to the local browser through the automation connection. The server has no source-file routes and the browser blocks external requests. Chromium closes the isolated profile at the end.

The timing protocol uses 30 fresh-worker pairs and 30 reused-worker pairs, with alternating arm order and one warm-up per arm before warm measurements. Each arm queries the same dataset, listing, revision and dates. The indexed arm fails on scan fallback. The runner compares its full output with the scan and its selected rows with the independent Decimal projection. It reports sample counts, median and p95 for worker time, worker transport, local result indication and automation wall time. Fresh-worker measurements do not control OS disk caches. The result indicator is the benchmark’s DOM, so these timings do not claim production chart or search latency. The original baseline has no comparable official-history path. These pairs compare the current indexed and canonical-scan paths within one build.

With the supplied unavailable packet, source-dependent checks return `NOT_RUN` and no benchmark samples are recorded.
