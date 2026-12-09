# PR #289 — ROI-A/B Sections reliability
## 0. PR Mission Control
|Field|Value|
|---|---|
|Mission|Prevent unrelated feed failure from stopping Top Stories|
|Source|Owner-approved ROI-A/B|
|PR|[289](https://github.com/reallakshman19/NWv-7/pull/289) — draft OPEN|
|Branch|fix/sections-roi-reliability|
|Base|b2bdc0829a5846bfe14d51c9c72fa8ccbfe732c7|
|Stage|3: parallel-path falsification and paired browser proof|
|Engineering|ROI-A implemented; ROI-B delivery and cold-lane progressive candidate implemented|
|Validation|Prior NW 6/6 workflows; current independent TLS 5/5 after correction; paired browser and history CI pending|
|Next|Inspect paired 30+30 results and 672 historical samples; no merge|

Handover in 60 seconds: material checkpoint 8968a3db8b0705e77e343a57c082bcfa6e635176; draft PR remains open. ROI-A previously validated; ROI-D disproved V1.1a nested relay priority and corrected separate transport ownership. Exact before/after relay and four imports checked by Git hashes. Local real TLS 3/5 -> 5/5, 1204 ms -> 9 ms first eligible candidate; final selection 1207 ms, not faster. NW production reader unchanged this turn. Both repositories now have an advisory real-data 30-case browser harness for exact base and candidate builds and a 672-interval committed-history probe. Neither private CI nor deployed browser success established. Next: inspect actual artifacts, compute paired outcome rates, document unknowns. No merge.
## 1. Mission and engineering intent
Improve healthy-lane availability and time to publication; no new backend or duplicated collectors. Scope collector, existing workflow, reader, private relay as appropriate. No merge, no artificial quality blockers.
## 2. Mission status
|Work item|Priority|Status|Stage|Evidence|
|---|---|---|---|---|
|ROI-A|High|IMPLEMENTED|2|Local 5/5, hosted pending|
|ROI-B|High|IN_PROGRESS|2|Progressive reading and private direct route; full deployed proof pending|
## 3. Engineering item register
|ID|Type|Priority|Status|Summary|Current PR?|
|---|---|---|---|---|---|
|ISS-001|Defect|Critical|IMPLEMENTED|World gate blocks unrelated sections|Yes|
|ISS-002|Defect|High|IMPLEMENTED|Serial duplicated feed reads|Yes|
|RISK-001|Risk|High|IN_PROGRESS|Old lane timestamp/withdrawal ownership|Yes|
|IMP-001|Improvement|High|IN_PROGRESS|Direct data delivery and progressive reader|Yes|
|RISK-002|Risk|High|DEFERRED|Correlated Actions outage; independent executor ROI not proven|No|

## 4. Stage 2 implementation and evidence
Material candidate: 6e012a6a5cb12d97c610848bc6d6bfdd73baa4a5. No merge. New modules sections_feed_transport.py and sections_lane_reconcile.py; configuration in section_sources.json; workflow uses --advisory for legacy cross-lane quality. Lane timestamp/status integrated in authority, fetcher, reading retention, provider rows and recovery due. Direct managed Netlify route uses private configured commit root; Pages fallback in parallel; existing receipt routes unchanged. Progressive selector notifies existing cold-lane reading store while final authority awaits all candidates; does not claim all populated-layout state transitions are verified.
Local independent benchmark: exact Git blob SHA matches for transport 8ff5485ff191a42d9e6a35407e7668aa2ebea1a8, reconcile 84877689c6cd0d7899eea75e64114c706aeefe27, gate fa36c6902ff5c6957a27c132163ae3590bf44616 and prefetch common a67d4238e7655507c13afad51619cb1b8bd4fbe6. 11 projected actual story records from NW corpus blob 381114e6dc3406e0d237409e5a648e61711cfad0 (not full source bytes). C1 World absent: 9/10 fresh lanes, 2 top records, World retains old clock. C2 all inputs empty: no fresh lanes. C3 actual loopback HTTP: serial 41 requests 6.243s; candidate 38 requests 0.777s; 8.03x; one 503; successful bytes preserved. G1 expired retention rejected. G2 explicit withdrawal excluded while another prior top item retained. All 5 passed in 7.374s. This is a controlled transport and policy benchmark; live RSS, exact full-corpus tests, private TLS, real browser and direct production delivery remain pending. Existing CI contains additional tests. Local container cannot resolve GitHub host. No production deployment or configuration changed. Existing total-outage preserved publication has not been separately tested with withdrawal-only input; review before claiming complete withdrawal correctness. Full lane-wise cross-route authority reconciliation remains deferred pending actual browser evidence.
## Next
Inspect exact-head workflow conclusions and actual logs; prove source-to-render across both repositories and direct Netlify route, with no merge. Independent Actions outage remains deferred.

## 5. Stage 3 — ROI-D/E, 9 December 2026
Material candidate 8968a3db8b0705e77e343a57c082bcfa6e635176; no merge. New source-to-screen harness scripts/test_sections_roi_browser.mjs: 3 Home layouts x 2 viewports x 5 real socket fault cases, exact baseline and candidate build variants (30 each per repo, 120 total planned). Uses two unchanged Git historical publications, original article links and producer clocks, local HTTPS/HTTP sockets, browser UI refresh without reload. If suitable historical pair unavailable record zero attempted, not fabricated data. Browser artifact logs count actual attempts; advisory job, not a new release gate. Managed test origin HTTPS, actual relay module from selected build revision; no bundled rescue in managed newer-alternate scenario. Retrospective scripts/measure_sections_roi_history.mjs checks 672 15-min samples across seven days based on actual Git commit chronology, not live delivery, uptime or candidate counterfactual. Prospective paired 7-day application availability not yet possible without accessible equivalent deployments.
ISS-003 confirmed: nested private relay launched two requests but preferred direct even if slow or older, masking healthy/newer Pages. Local exact blob proof of production relay e03321e56e007f10795196c9333ecf346fc88015 and four imports 378c1f096cdb53739d348a870e2888d08fbc56c8, 9cf3129983f5c216af1c906b818e87144c70e0f0, b9a481eb0ee7887415ef8a187877031413a87ec9, d959fceadedaafe29f710c7d1b5fdc78cc6aeae4. Replay projected actual older V1 data from blob e4f9df979ab0be1bfd60a636b49d2df351598b57 (6 records) and newer NW from 381114e6dc3406e0d237409e5a648e61711cfad0 (11 records), both authority-valid at replay clock. C1 direct-only pass 60ms; C2 slow direct FAIL 1204ms despite immediate Pages; C3 newer Pages FAIL old fetchedAt 1796784962292 selected; G1 both fail pass 502; G2 Pages-only pass 6ms and no private headers. Corrected V1 relay blob 8c58f3c4cd1488571f2ecaad84acfbf1676ad1b6 and loader f1d1bf9bb6bea2f0de2c684a765abedaf02accb5: independent direct endpoint and existing Pages relay plus bundle; compare via existing selector. Repeat actual TLS 5/5: C1 49ms first / 51ms final, C2 9ms first /1207ms final, C3 newer timestamp 1796816103762 selected (6ms first/8ms final), G1 correct no candidate, G2 5ms / no private headers. Test success 60%->100%, +40 percentage points; not operational uptime. First candidate is reading-store callback, not demonstrated full screen latency; cross-lane per-route reconciliation remains unverified. Local test output appended to shared engineering roadmap; hosted CI still pending, private Actions availability remains uncertain. Preserve receipt route and prior identity tests. No production config, deployment, merge or new storage. Next: 120 paired browser cases and 1344 historical samples across two repositories; quantify measured rates only, then live availability with matching deployments when accessible.
