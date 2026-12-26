# News & Weather Market — Source authorization and release-candidate custody

**Review date:** 19 November 2026. **Authority:** read-only source/licensing investigation and private candidate preparation; no merge, data redistribution or deployment.

## Source-rights findings

| Data class | Supplier / technical observation | Legitimate route | Decision |
| --- | --- | --- | --- |
| 6 India indices incl. SENSEX | Yahoo Finance charts derived from exchange/index data; no shown public rebroadcast grant | NSE Data & Analytics, BSE/index owners or explicitly authorized public-web-display reseller | UNVERIFIED — no new quote publication |
| 16 tracked NSE shares and derived movers | Yahoo *.NS chart source; NSE data policy governs use and redistribution by agreement | Obtain written web display, storage and downstream distribution license covering selected shares and derived percentages | UNVERIFIED — no new quote publication |
| AMFI NAV / NFO | Public AMFI endpoint, site terms limit access to personal/non-commercial use and prohibit unauthorized public publication | Obtain AMFI written permission or independently licensed NAV/NFO publisher | UNVERIFIED — no new NAV/NFO publication |
| BSE IPO | HTTP 403 observed in one-time source dry run | Link official BSE/NSE public issue pages; investigate a licensed BSE feed, no proxy bypass | UNAVAILABLE — not evidence of zero IPOs |
| OMR/INR calculator | ExchangeRate-API open endpoint | Direct browser conversion with linked attribution, caching and 429 limits; no republishing provider rates | CONDITIONAL CONVERSION USE, not data redistribution |

Official references:
- NSE Data Sharing & Usage Policy: https://www.nseindia.in/static/market-data/nse-data-policy
- NSE subscriptions and authorized vendors: https://www.nse.in/static/market-data/real-time-data-subscription
- NSE site Terms: https://www.nseindia.in/static/nse-terms-of-use
- BSE data-feed catalogue: https://marketdata.bseindia.com/
- BSE public issues: https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx
- NSE public issues: https://www.nseindia.com/market-data/all-upcoming-issues-ipo
- AMFI site terms: https://www.amfiindia.com/terms-of-use
- Yahoo terms: https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html
- Yahoo third-party market providers: https://help.yahoo.com/kb/finance/SLN2310.html
- ExchangeRate-API open access terms: https://www.exchangerate-api.com/docs/free

Availability, attribution, non-commercial personal use, delayed quotations, or a successful HTTP request must never be misrepresented as permission to publicly publish the feed. This is an engineering rights screen, not a legal clearance.

## Market_S sources (added 22 December 2026)

Market_S (`#/market-s`) reads or embeds these in the visitor's own browser. Nothing below is copied into this repository, and no price is published by us. The list in code is `src/market/registry/sourceRegistry.js`.

| Source | Used for | How it is used | Terms seen | Decision |
| --- | --- | --- | --- | --- |
| Frankfurter | Currency rates, 45 days | Read | Open service on central bank rates | Use, first source |
| ExchangeRate-API (open endpoint) | Currency rates | Read | Free with a visible credit link, no republishing | Use as second source, credit shown |
| Currency API (Pages) | Currency and metals, daily | Read | Open data | Use as last source, and for the start-of-day metal price |
| Gold API | Gold, silver, platinum, copper | Read | Free, asks for no bursts | Use, one request a second |
| Binance public data | Crypto | Read | Public market-data address | Use, first source |
| Coinbase | Crypto | Read | Public rates endpoint | Use as second source |
| Bank for International Settlements | Policy rates | Read | Open statistics, source named | Use |
| World Bank | Inflation, GDP growth | Read | Open data, source named | Use |
| MFapi | Fund NAV, history, fund list | Read | Free service | Use, first source, own browser only |
| captnemo | Fund NAV by ISIN | Read | Free service | Use as second source |
| Pulse by Zerodha, Mint, BusinessLine | Headlines | Headline, time and link, read through Feedr or rss2json | Feeds offered for personal, non-commercial reading | Use. No article text or picture. Every headline opens the publisher |
| Reserve Bank of India | Press release titles | Read, same route | Reproduction allowed with the source named | Use |
| Shared lists | Names of stocks and funds the owner shares | Read | The owner's own public text file, no prices | Use. See `docs/operations/FAMILY_SITE.md` |
| Plenitude, TradingView, AlphaTradeAI | Index, sector, stock, IPO, results, world, event boxes | Provider's own box | Offered for embedding | Embed whole. Never read, copied or tested by robot |
| Trendlyne | Stock score, SWOT, checklist, technical boxes | Provider's own box | Widget page invites embedding | Embed whole. Never read, copied or tested by robot |
| Upstox | Nothing in Market_S | Not contacted | Private use only, not for other users of a website | Market_B on the owner's PC only |
| NSE's own data service (`mcp.nseindia.in`) | Nothing in Market_S | Not contacted. It also refuses other web pages | Educational and research use, not for republishing | Market_B on the owner's PC only |
| AMFI NAV file | Nothing in Market_S | Not contacted | Personal, non-commercial use | Market_B on the owner's PC only, when MFapi is down |

**Left out on purpose:** CNBC-TV18, The Economic Times and Moneycontrol feeds (their terms forbid showing them on another site), and SEBI releases (its site asks for permission by email, and its orders print personal tax numbers).

`scripts/test_market_s_no_files.mjs` and `scripts/test_market_s_browser.mjs` fail if Market_S contacts Upstox, NSE, BSE, AMFI or a local address. Links that the reader presses are allowed.

## Specific permission to obtain

Ask the vendor or exchange/data licensor for an executed agreement identifying the data and upstream rights holder, precise web audience and territory, 6 indices, 16 NSE symbols, derived movers, delayed/daily clocks, historical/cached data, static JSON in a public GitHub repository, GitHub Pages/Cloudflare public display and CDN caching, retention periods, redistribution clauses, financial use class, attribution, effective dates and termination. An index-data licensor may be separate from the exchange. Obtain separate NAV/NFO rights as applicable. Keep original evidence outside public repositories.

## Private release-candidate workflow

The source-dated live dry run from Slice 7 discarded its candidate and did not authorize publication. The existing public snapshot remains old and has no 16-share equity array. Do not synthesize source values or revive the old candidate's collection time.

Use scripts/prepare_market_publication_candidate.mjs with these arguments after approved source acquisition and signed permission documents:
- --candidate /private/input/market_snapshot.json
- --nav-sidecar /private/input/mutual_fund_snapshot.json
- --health-sidecar /private/input/market_source_health.json
- --rights /private/rights/rights.json
- --evidence-dir /private/rights/evidence
- --out-dir /private/output/market-candidate
- --stage (optional private staging only)

All three assets must share the original source-generated collection timestamp and agree on NAV contents, NAV source health, publisher validation and full market source-health receipt. Every asset is independently hashed with SHA-256; an ordered bundle digest binds all three as an additional rights-manifest reference. No candidate values are printed in metadata receipts. Private output must be outside the checkout and no workflow deploys or writes public/data.

The intentionally unapproved RIGHTS_EVIDENCE_TEMPLATE.json requires a candidate SHA-256, full bundle SHA-256, applicable grants for each present class and source layer, grant ID, named grantor/licensee, rights (public-display, reproduce, distribute), effective window, private evidence filename and SHA-256. Indices and equities require provider and underlying-exchange coverage, even if a comprehensive executed agreement might eventually cover both.

**The gate does not grant rights:** matching evidence bytes do not prove contract authenticity, legal sufficiency or correct authorized use. The result always states HOLD_FOR_LEGAL_AND_OWNER_APPROVAL and publicationAuthorized=false. Technical and document-hash checks merely establish a private inspection/staging result; a human rights reviewer and separate explicit Owner approval of exact asset/commit hashes are necessary before production release.

## Current release disposition

- ENGINEERING: Slice 8A draft PR #176 previously passed 93 Node, 44 Python, 88 focused Vitest, 1,915 full-app Vitest (8 skipped), build/lint and 45 Chromium fixture assertions.
- DATA: existing public/data/market_snapshot.json failed the 24-hour source age and 16-equity readiness requirements at latest inspection.
- RIGHTS: not established for public quote, NAV or IPO redistribution. Do not publish or request additional unlicensed live source values for this release candidate.
- AUTHORITY: no merge or deployment has been approved. A production scheduled refresh workflow on main may still exist; this preparation branch does not change it.

Next human decision: obtain applicable written source licenses or select a licensed vendor, review all affected clauses, then prepare one fresh candidate from an authorized source and record exact bundle SHA-256 for a separate release authorization.

## Browser-Direct Option B Addenda (4 Dec 2026 Owner Direction)

While **public static/repository snapshot publication remains strictly closed (`HOLD`)**, the optional third-party integrations below have no verified redistribution grant. They are browser-direct or display-only; `Live Feeds` is off in a new browser and remembers an explicit choice:

| Provider / Transport | Role in Market Desk | Custody & Safeguard Conditions |
| --- | --- | --- |
| [AlphaTradeAI heatmaps](https://alphatradeai.in/widgets) | Attributed, sandboxed provider display only | Static dashboard loads one selected heatmap when widgets are enabled. Allow only NIFTY 50, Bank NIFTY and sectors in light or dark mode. Keep provider attribution and the session date visible. No extraction, storage, valuation or redistribution. Data can be delayed. |
| `plenitude.co.in` (`/embed/indices`, `/sectors`, `/stock`, `/fund`, `/commodities`, `/ipo`, `/results`, `/market`) | Sandboxed provider-hosted display (`DISPLAY_PROVIDER_ONLY`) | Strictly `sandbox="allow-scripts allow-same-origin allow-popups"`, `referrerPolicy="no-referrer"`, theme-synchronized query allowlist only (`isValidPlenitudeEmbedUrl`), zero DOM extraction or local caching, session-checked badges (`After Hours` / `Closed` / `OFFLINE` on error). |
| `tradingview.com` (`s3.tradingview.com` widgets) & `goldprice.dev` | Sandboxed provider-hosted EOD / bullion fallback (`DISPLAY_PROVIDER_ONLY`) | Strict preflight via `checkPriceSourceRequest` (`CAPABILITIES` allowlist), `no-referrer` opaque/sandboxed frames, explicit error/timeout recovery links, zero extraction. |
| `api.gold-api.com` (`XAU`, `XAG`) | Direct browser CORS spot quote (`BROWSER_DIRECT_CONDITIONAL`) | 4KB response bound, 120s `LIVE` freshness cap (`LAST_TRADED` up to 72h, expired `>72h` rejected), `healthStore` receipt recording, user-clearable via `ClearCacheModal` (`commodities` target). |
| `@fawazahmed0/currency-api` (Cloudflare Pages & jsDelivr CDN) | MIT open-source daily FX fallback for `OMR/INR` (`BROWSER_DIRECT_CONDITIONAL`) | Attribution persisted across page reloads (`deliverySource`), never relabeled as ECB/Frankfurter when CDN/Pages served the rate. |
| `api.mfapi.in` | Browser-direct AMFI-derived scheme NAV lookup (`BROWSER_DIRECT_CONDITIONAL`) | Saved user scheme codes only (`<=12`), bounded 7-day retention, explicit original NAV date vs check timestamp. |
