# PR297 roadmap — original scope and reconciled continuation
Original owner scope (preserved): N01 rolling five-day ledger (3k–10k real reports); N02 semantic/entity retrieval (250 real rank-anchor queries, 200-report incremental refresh); N03 typed persistent story identity (200 independently labelled relationships, precision >=95%, recall >=80%); N04 distinct source claims and angle projection (300 claims, 50 same-day cases); N05 top ten eligible stories from shared Top50, day + expansion, lightweight reader (15 editions × 3 modes × 2 viewports).
Performance objectives, not measured achievements: producer <=120 s incremental, manifest <=50 KB and details <=100 KB compressed, cached read <=200 ms, cold read <=1.5 s under 4G/4x CPU, expand <=100 ms; no additional Main startup work. Use actual samples; no mock data or forced fill.
Current evidence at f80400c1e2563963ed93d81c603c4eea7b1d3def: N01 validated real archive replay; N02 actual ONNX execution/cache reuse, accuracy unproven; N03 selection FAILED (0/14), N04 projection verified with human-provided labels, automatic extraction unverified; N05 wired, browser and nonempty performance unverified.
## Next five
| Task | Scope and quantitative objective | Why now; alternative rejected |
|---|---|---|
| N03-R1 | Capture 14 anchor decision trails; 200 independently labelled positive/hard-negative held-out relationships; precision >=95%, recall >=80%; generalized identity | Zero selections and only four explicit scopes; reject loosening similarity threshold or story-specific keywords |
| N02/N05-R1 | Read-only shared rank extension over 15 editions, up to 50 genuine admitted anchors; exact Main selected prefix and byte parity | Existing rank authority supplies 14 only; reject fabricating ranks or altering Main diversity caps |
| N04-R1 | 300 independent claim labels, >=50 same-day cases, preserve contradictions, repeated syndicated facts and genuinely new claims | Human-labelled projection is not automatic extraction; reject count-based angle heuristics |
| N01/N02-R2 | Real 3k/10k if archive available, 200-report increment; audit artifact retention; verify time window and nonempty payload; <=120 s target | Cache verified only identical replay; reject synthetic scale or empty payload benchmark |
| N05-R2 | 90 actual edition/mode/viewport cases; 200 ms cached, 1.5 s cold, 100 ms expansion targets; no Main regression | UI integration and fallback not proved; reject green unit suite as substitute for real browser |
Continue with warnings; no artificial gates; no forced count or merge without owner Approved.

## Stage5 next batch
1. Inspect 14 actual rank traces and selected timelines; repair generalized identity precision/recall against 200 independent pairs.
2. Verify 15 actual rank editions where available and prefix parity; no forced Top50.
3. Compare canonical claims to 300 independent labels, 50 same-day where available, including revisions and paraphrases.
4. Measure warm and 200-report incremental producer; 3k/10k if available, target <=120s.
5. Inspect actual two-viewport Chromium screenshots and extend to 90 available edition/mode/viewport scenarios; measure nonempty cached/cold/expand.

### Stage 6 candidate supplement — 12 December 2026
Performance-first: exact identical-corpus retrieval cache, dependency-aware pair cache, bounded final top-K, conservative dated named-object witness, mixed novelty correction, shared Main ranker unchanged, lazy legacy fallback and actual pinned rank/browser replay. Current semantic vector scan remains exact on changed corpus; no fabricated speed/recall claim. Stage 5 actual 3/17 published and 974 B max compressed detail; browser strict locator failed. Stage 6 execution pending. Next: actual CI artifacts, 200 changed reports and available 3k/10k workloads, 200 independent relationship labels and 300 claim labels (50 same-day where available), baseline/candidate Main startup, desktop/mobile reader. No merge. Stage 1 original evidence unchanged.
