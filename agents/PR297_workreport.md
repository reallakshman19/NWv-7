# PR297 — Insight story-first producer
## 0. PR Mission Control
| Field | State |
|---|---|
| Mission | INS-N01–05: persistent story intelligence and lightweight reader |
| Source | Owner five-day proof, same-day plus expansion, performance plan |
| PR | #297 draft OPEN |
| Branch | feat/insight-story-first-producer |
| Base | 0ffd19cb694ff4be1f3921b9289f049c7cc2235f |
| Previous verified HEAD | f2b799a21adeecd4dd8411e2b957da8ef0641f3e |
| Current stage | 2 — first production checkpoint |
| Last completed stage | 1 — mission initialized |
| Engineering status | Partial implementation; no merge |
| Exact next action | Run Node publisher/replay, implement semantic/entity retrieval and typed graph on independent labels |
Handover in 60 seconds: N01 ledger and N02 lexical retrieval implemented, exact function replay against five real dated publications completed. Producer integration is advisory; actual scheduled publication and Node/browser test remain unverified. N03–05 not implemented. Highest risk is false associations from lexical similarity and missing live ranking/reader contract. Do not treat BM25 hits as story matches.
## 1. Mission and engineering intent
Build a story ledger independent of legacy clustering, preserve distinct source claims and same-day angles, keep expensive analysis off the browser, leave Main ranking intact. No paid APIs, forced daily quota, new artificial gates, mocks or merge without approval. Processing constants in config; runtime settings UI still pending. GitHub is the source of record; the producer store lives outside public/.
## 2. Mission status
| Item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| N01 source ledger | P0 | IMPLEMENTED | 2 | 4,736 rows; 2,854 URLs; 2,921 versions |
| N02 lexical retrieval | P0 | IMPLEMENTED (partial) | 2 | 2,716 reused, 138 recomputed |
| N02 semantic/entity index | P0 | NOT_STARTED | 2 | no claim of semantic accuracy |
| N03 typed story graph | P0 | NOT_STARTED | 2 | independently labelled associations needed |
| N04 claim/angle projection | P0 | NOT_STARTED | 2 | 300 claims and same-day controls pending |
| N05 lightweight reader | P0 | NOT_STARTED | 2 | no UI change or browser benchmark |
| Node replay and publication | P0 | IN_PROGRESS | 2 | script and workflow wired; actual execution pending |
## 3. Engineering item register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | defect | P0 | ACCEPTED | incomplete December 11 source data | yes |
| RISK-001 | risk | P0 | INVESTIGATING | lexical retrieval cannot prove identity | yes |
| DEC-001 | decision | P0 | ACCEPTED | separate producer-side architecture | yes |
| RISK-002 | risk | P1 | INVESTIGATING | local Git DNS unavailable; Node/browser not executed | yes |
| ISS-002 | defect | P0 | IMPLEMENTED | initial connector replay rejected every row due to missing URL API; corrected and nonempty assertions added | yes |
| RISK-003 | risk | P1 | INVESTIGATING | real publication workflow and retention not executed | yes |
| QST-001 | question | P0 | INVESTIGATING | exact Top50 rank eligibility and live authority intersection | yes |
## 4. Validation
Actual exact function execution in connector JS: 4,736 source observations, 2,854 canonical URLs, 67 additional source versions, 2,921 versions, 1,815 duplicate observations. Repeat index: 2,854 reused / 0 recomputed. Fourth-to-fifth snapshot replay: 2,716 reused / 138 computed. Eight non-vacuous checks reported in audit/evidence/insight-story-first-n01-n02-20261212.json. Generic lexical retrieval for five owner example threads, not exhaustive gold-label accuracy. Rolling 120h clock uses latest archive acquisition time; unlike earlier UTC-date diagnostic, includes some Dec 6 reports. No semantic model, measured browser performance, independent accuracy or verified Main runtime parity. Initial failed empty replay is superseded, not passed. 
## 5. Next five
1. Node actual archive execution and real publisher manifest/retention replay; compare 3k/10k rows.
2. Incremental semantic and entity indexes; 250 rank-anchor queries.
3. Typed story graph; 200 independently annotated relationships, >=95% precision and >=80% recall targets.
4. Claims and angle projection; 300 claims including 50 same-day cases; preserve contradictions and changes.
5. Lightweight ranked reader, + disclosure, 15 editions × 3 modes × 2 viewports and cold/warm measurements.
No merge. Owner approval required.
