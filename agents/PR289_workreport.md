# PR #289 — ROI-A/B Sections reliability
## 0. PR Mission Control
|Field|Value|
|---|---|
|Mission|Prevent unrelated feed failure from stopping Top Stories|
|Source|Owner-approved ROI-A/B|
|PR|[289](https://github.com/reallakshman19/NWv-7/pull/289) — draft OPEN|
|Branch|fix/sections-roi-reliability|
|Base|b2bdc0829a5846bfe14d51c9c72fa8ccbfe732c7|
|Stage|2: implementation and validation|
|Engineering|ROI-A implemented; ROI-B delivery and cold-lane progressive candidate implemented|
|Validation|5/5 independent controlled Python tests; hosted/browser pending|
|Next|Inspect exact-head CI and browser/relay outcomes; no merge|

Handover in 60 seconds: Material candidate 6e012a6a5cb12d97c610848bc6d6bfdd73baa4a5; draft PR only. Collector now fetches 38 distinct URLs with configurable concurrency, preserves old lane clocks, does not reject valid Top Stories for World quality, and leaves prior publication on total outage. Existing schema and atomic publisher reused. Early validated candidates reach existing reading-only store; final authority still awaits candidates. NW independent delivery remains dependent on actual neutral route configuration. Actual local benchmark 5/5, 41 -> 38 requests, 6.243s -> 0.777s (8.03x) on controlled loopback, not live RSS or end-to-end browser. Highest risk: production deployment and reader-state regression not yet proven. No merge.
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
