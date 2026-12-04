# Live Markets Dashboard checkpoint and draft plan

Updated 4 December 2026 (Option B Live-First Telemetry & Truthful Source Coverage Rollout). The deployed baseline is `02c5dc768e72608e2d84eaf6c20234ae88e3bfc9`. [Markets dashboard](https://reallakshman19.github.io/NWv-7/#/markets?view=overview) · [Pages deployment](https://github.com/reallakshman19/NWv-7/actions/runs/46279227181) · [Published manifest](https://reallakshman19.github.io/NWv-7/newsdata/pages_data_manifest.json)

> **Optional live feeds (4 Dec 2026):** A fresh browser starts with `Live Feeds: Off`. Explicitly enabling the persisted preference brings in sandboxed `plenitude.co.in` index/market/sector/equity/fund/commodities/IPO widgets and `goldprice.dev` display fallbacks cleanly without extraction or static JSON redistribution. Note `FallbackCoveragePanel` strictly separates **qualified automatic network fallbacks** (shown below) from **hosted display embeds**, **local caches**, and **official links** so no synthetic `3 / 3` automatic claim is made.

## Deployed baseline

| Area | Available today |
| --- | --- |
| Overview and watchlist | Benchmarks and the compact watchlist appear on the first screen at the tested phone, tablet and desktop widths. The watchlist links to each saved NSE listing. The attributed TradingView panel shows separate BSE closes for the supported BSE counterparts. [PR #221](https://github.com/reallakshman19/NWv-7/pull/221) · [PR #224](https://github.com/reallakshman19/NWv-7/pull/224) |
| Indices and sectors | TradingView displays BSE closes for SENSEX, BSE 500 and the 14 stocks across six sector tabs. Headline and sector NSE benchmarks link to their sources. [PR #222](https://github.com/reallakshman19/NWv-7/pull/222) |
| Portfolio | A holding takes its valuation from a dated manual mark for the exact listing. The mark dialog offers the matching official NSE quote link for a supported NSE holding. [PR #223](https://github.com/reallakshman19/NWv-7/pull/223) |
| Currency | TradingView displays intraday USD/INR, EUR/INR and GBP/INR. The native daily USD/INR reference switches from Frankfurter to the ECB Data API on failure. The 7-, 30- and 90-day USD/INR charts attribute the delivery source and retain the ECB reference basis. The dated OMR/INR reference is an on-demand Frankfurter lookup. [PR #224](https://github.com/reallakshman19/NWv-7/pull/224) · [PR #225](https://github.com/reallakshman19/NWv-7/pull/225) |
| Gold | Gold-API supplies indicative XAU/USD spot in USD per troy ounce. The browser checks every 30 seconds while visible and `Live Feeds` is `On`. It retains one verified observation per metal in bounded browser storage (`nw7.market-commodities.v1`) for up to 72 hours (clearable via Data Health with generation-fenced inflight cancellation) and can show the attributed OANDA widget on failure. The India Gold 999 link leads to the dated IBJA benchmark. [PR #224](https://github.com/reallakshman19/NWv-7/pull/224) |
| Mutual funds | Search by scheme name or code. The exact scheme's MFapi NAV date is shown separately from its check time. The browser retains up to 12 verified scheme NAVs for seven days. Data Health → Cache Management clears retained values and prevents pending pre-clear lookups from restoring them. [PR #222](https://github.com/reallakshman19/NWv-7/pull/222) · [PR #225](https://github.com/reallakshman19/NWv-7/pull/225) |

Production checks used real ECB data and MFapi scheme `125497`, both dated 27 November 2026. [SIMULATED] provider outages verified the ECB fallback, the retained NAV across reload and NAV cache clearing. The public native snapshot remains in `free-open-only` mode with zero index and equity rows. [Public snapshot](https://reallakshman19.github.io/NWv-7/data/market_snapshot.json)

## Coverage and three-fallback target

The target is **one primary and three qualified automatic fallbacks per instrument and data type**. Count separate delivery operators and record their common upstream, if any. A source must cover the same instrument, venue, currency, unit, price type and cadence. Embedded displays and reference links provide additional ways to view prices. Record those options alongside the automatic feed count.

| Segment | Qualified delivery today | Candidates and qualification gaps |
| --- | --- | --- |
| NSE stocks and indices | No public native feed. | TrueData lists the 16 tracked equities and all seven required indices. Verify exact coverage with Global Datafeeds and direct NSE. NSE MCP offers delayed informational data. Confirm public display, derived movers and breadth, retention and portfolio rights before activation. [TrueData catalog](https://feedback.truedata.in/knowledge-base/article/market-data-api-ws_api-symbol-lists) · [Global Datafeeds coverage](https://globaldatafeeds.in/global-datafeeds-apis/global-datafeeds-apis/introduction/supported-exchanges/) · [NSE data policy](https://betanseapi.nseindia.com/static/market-data/nse-data-policy) · [NSE MCP](https://www.nseindia.in/nse-mcp) |
| BSE stocks and indices | TradingView BSE end-of-day display. | TrueData, Global Datafeeds and BSE Self Data Feed are candidates for native delivery. Verify each BSE listing, SENSEX, BSE 500, allowed delay and public reuse. [BSE feeds](https://marketdata.bseindia.com/) · [TradingView widget coverage](https://www.tradingview.com/widget-docs/markets/asia-pacific/) |
| USD/INR, EUR/INR and GBP/INR | TradingView intraday display. Native dated USD/INR uses Frankfurter and the direct ECB Data API, with the same ECB basis. | Qualify extra dated transports and any intraday machine feeds separately. Bank of Canada CAD crosses are dated comparison candidates for all three pairs. Verify the underlying reuse terms. [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) · [Frankfurter](https://frankfurter.dev/) · [Bank of Canada Valet](https://www.bankofcanada.ca/valet/docs) |
| OMR/INR | Frankfurter on-demand dated reference. | `FX_IDC:OMRINR` rendered in a TradingView trial. Qualify exact pair, cadence and rights for every extra delivery. Central Bank of Oman input can already contribute to the Frankfurter blend. [Frankfurter methodology](https://frankfurter.dev/) · [Central Bank of Oman rates](https://cbo.gov.om/Pages/DFESearch.aspx) |
| Global spot gold | Gold-API native XAU/USD plus the TradingView OANDA display fallback. | GoldBroker and BullionVault offer display alternatives. Metals.Dev has a limited keyed tier. GoldPrice.dev offers a delayed route without browser CORS. Assess its terms and whether server-rendered display is appropriate before counting it. [Gold-API terms](https://gold-api.com/terms) · [GoldBroker widget](https://goldbroker.com/widget/gold-prices) · [BullionVault chart](https://www.bullionvault.com/help/custom_gold_price_charts.html) · [Metals.Dev plans](https://metals.dev/pricing) · [GoldPrice.dev terms](https://goldprice.dev/terms) |
| India Gold 999 | Dated IBJA benchmark link. | Metals.Dev lists IBJA as an authority. Verify exact purity, AM/PM observation, date, INR per 10 g and rights. Keep global spot, futures and retail prices on separate cards. [IBJA](https://ibjarates.com/) · [Metals.Dev API](https://metals.dev/docs) |
| Mutual-fund NAV | MFapi on-demand by scheme and browser-local retention. | TIGZIG and India API returned matching NAVs with browser CORS during exact-code checks. mfnav.in also returned exact schemes, with no Pages CORS on the tested endpoint and some older dates. Confirm public display and retention rights for each transport. All rely on the reported NAV distributed through AMFI. [MFapi](https://www.mfapi.in/docs/) · [TIGZIG](https://blog.tigzig.com/apis/mf-nav) · [India API](https://api.dharun.dev/docs/mutual-funds) · [mfnav.in](https://mfnav.in/api-docs) · [AMFI terms](https://www.amfiindia.com/terms-of-use) |

### Tracked Indian instruments

The headline benchmarks are NIFTY 50, NIFTY Bank, SENSEX and BSE 500.

| Sector tab | Benchmark | Tracked stocks |
| --- | --- | --- |
| Banking & Financials | NIFTY Bank | HDFCBANK, ICICIBANK, SBIN, KOTAKBANK, AXISBANK, BAJFINANCE |
| Information Technology | NIFTY IT | TCS, INFY, WIPRO |
| Automobiles | NIFTY Auto | MARUTI |
| Pharma & Healthcare | NIFTY Pharma | SUNPHARMA |
| Consumer Goods (FMCG) | NIFTY FMCG | ITC, HINDUNILVR |
| Energy | NIFTY Energy | RELIANCE |

Include BHARTIARTL and LT in the 16-stock movers universe. Rank using the same venue's prior close and show coverage alongside the ranking. Obtain dedicated coverage for exchange-wide breadth.

## Retention and failover plan

Use these starting limits for an app-managed archive, subject to each provider's storage terms.

| Record | Starting limit | Behavior |
| --- | --- | --- |
| Latest verified quote | One per exact instrument, venue and price type | Store the source observation time and the check time separately. A failed request leaves both original times intact. Keep a valid last close on closed days. After two missed expected sessions, move the quote out of the current card and leave it in eligible history. |
| Intraday history | 15-minute bars for 10 trading sessions | Store permitted bars with their basis and session. Leave gaps where observations are missing. |
| Dated history | 90 valid daily closes, reference observations or reported NAVs per series | Keep the provider date and provenance. Apply corrections to the matching date and series. |
| Source health | 30 days | Retain source ID, outcome, response timing, observation date and fallback reason. |
| Portfolio ledger and manual marks | User-controlled retention and export | Keep trades and marks outside market cache expiry. Store them locally and preserve the exact listing and mark date. |

Advance to the next qualified feed on timeout, rate limit, malformed data, wrong instrument, missing price or a missed expected update. Verify source time even when HTTP returns 200. Keep the last valid observation with its original timestamp when all eligible feeds fail. Show **Unavailable** when no valid observation remains. Display an explicit cadence such as **Live**, **Delayed**, **Last close**, **Daily reference**, **Reported NAV** or **Last verified**.

Use source-specific polling and backoff. Merge by exact series identity and provider date, then atomically publish the latest admitted value. Treat exchange holidays and weekends as closed sessions. The tested USD/INR chart currently requests provider history on demand. A shared app-managed quote archive is a future deliverable.

## Implementation order

1. **Qualify feeds with real data.** Record provider rights and exact instrument coverage. Start with USD/INR, XAU/USD and dated NAV as limited release segments. Keep NSE and BSE venue-specific and confirm entitled data before attaching prices to those listings.
2. **Build shared retention for an approved segment.** Keep GitHub Pages as the frontend. Evaluate the repo's Worker and D1 retention pattern for bounded history, lookup caching and atomic publication. Keep provider keys in backend secrets. Confirm a storage owner, hosting budget and written retention basis before creating the shared archive. [Existing retention implementation](../../cloudflare/sections-shadow/src/retention.ts)
3. **Connect the desktop and mobile desk.** Use current benchmark, watchlist and sector components. Add a linked quote chart where data supports it. Use the qualified venue and source clock in the native cards, tracked movers and any future automated portfolio marks. Keep history, stale prices and same-session coverage visible.
4. **Test failure, expiry and recovery before expanding coverage.** Use real observations for each enabled source and marked simulations for rate limits, expired HTTP 200s, bad identifiers, one-source and all-source outages, holiday sessions and clear-cache races. Include an exact NAV code, a multi-stock sector and a single-stock sector. Run the responsive browser suite and confirm the deployed commit and public route. [Responsive browser suite](../../scripts/market_vnext_responsive.mjs)

## Resume here

Fetch `origin/main` for each implementation branch. Start from the [Overview](../../src/market/features/overview/MarketDeskOverview.jsx), [FX store](../../src/market/features/macro/macroStore.js), [ECB adapter](../../src/market/features/macro/ecbFxReference.js), [fund store](../../src/market/features/funds/fundStore.js) and [source registry](../../src/market/registry/sourceRegistry.js). Update the qualification table when a provider proves a new capability in the deployed environment.

## Approved free/open rollout

30 November 2026. [Draft #228](https://github.com/reallakshman19/NWv-7/pull/228) carries the implementation. The first checkpoint is `2b8b3a76f7ed9294ce101056dd89b77ad9322725`, based on `e6b52425570c3d0baa7af846299e42ea882b98d9`. At draft creation, `main` had advanced to `a6697e950695d9f2f3d3f4b460f71db54ce68c4e` with a Weather snapshot change. The first code commit adds the OMR/INR provider row and an official GoldPrice.dev display option on spot-gold outage. [USD/INR pilot #227](https://github.com/reallakshman19/NWv-7/pull/227) supplies the browser-side ECB fallback implementation and tests. Its Worker and D1 archive are staged separately.

- Pages-origin probes returned matching ECB fixings from Frankfurter, direct ECB and AllRatesToday for USD/INR, EUR/INR and GBP/INR. Assess newest expected fixing against the ECB publication calendar. Record those as separate deliveries of the same ECB data.
- GoldPrice.dev returned timestamped XAU/USD spot with a 15-minute delay. The JSON response omitted the browser access header. Use its licensed attributed widget as display recovery. Keep the IBJA link for the India Gold 999 date and AM/PM prices.
- TIGZIG and India API returned matching exact-code NAV, date, and usable browser access headers. Permission to display and retain their AMFI-derived observations is pending. MFapi remains user-triggered, with eligible browser retention.

### Candidate and release sequence

The current implementation is [draft #228 at `7c04c0e`](https://github.com/reallakshman19/NWv-7/commit/7c04c0e6eb4f6a6c9d52e2eb8afb00d0f5a4a685). It stacks the Overview quote, official PIB recovery, exact-scheme fund NAV recovery, the browser-side #227 FX work, Data Health coverage, and the remaining Market view integration. The verified preview showed the actual numeric TradingView OMR/INR quote and the dated peg-derived reference in Overview at 390 px and Currency & Macro at 1280 px. The public Pages manifest identified `a6697e950695d9f2f3d3f4b460f71db54ce68c4e` when it was checked on 30 November. [Public Pages manifest](https://reallakshman19.github.io/NWv-7/newsdata/pages_data_manifest.json)

On 1 December, the candidate passed 362 Market and MarketPage Vitest tests, 284 Node Market checks, seven PIB collection tests, the Vite build, the quote-free asset guard, and the responsive suite from 320 to 1280 px. The live browser proof independently confirmed the three automatic ECB references and verified that the Frankfurter OMR/INR and MFapi lookups started on request. [Candidate CI](https://github.com/reallakshman19/NWv-7/actions?query=branch%3Amarket%2Flive-data-fallback-rollout)

| Series or workspace | Qualified automatic fallbacks | Hosted embeds, cache & official recovery |
| --- | --- | --- |
| USD/INR, EUR/INR, GBP/INR daily | 2 of 3 each | Frankfurter (`primary`), ECB Data API, AllRatesToday (`2` automatic fallbacks) + retained 7-day local cache + TradingView / official ECB link. |
| USD/INR history | 1 of 3 | Frankfurter window series + ECB SDMX Data API (`1` automatic fallback) + retained dated FX observations + official ECB/RBI links. |
| OMR/INR | 1 of 3 | Frankfurter (`primary`), `@fawazahmed0/currency-api` (Cloudflare Pages primary CDN + jsDelivr mirror = `1` independent fallback operator) + `USD/INR × 2.6008` CBO peg estimate + TradingView & CBO portal links. |
| NSE, BSE and selected global indices | 0 of 3 | Sandboxed Plenitude `/embed/indices` & `/embed/sectors`, TradingView BSE/Asia-Pacific EOD widgets, and official NSE/BSE/publisher links. |
| Global spot gold and India Gold 999 | 0 of 3 | Direct `api.gold-api.com` (`XAU`/`XAG`, `LIVE` only `<120s`, `LAST_TRADED` up to 72h local cache), plus sandboxed Plenitude Commodities, GoldPrice.dev, TradingView OANDA, and official IBJA/LBMA links. |
| Mutual-fund NAV | 1 of 3 | `MFapi /latest` + `MFapi` 14-day windowed history (`1` automatic JSON fallback) + Plenitude `/embed/fund`, 7-day local cache, and official AMFI portal. |
| PIB economy releases | 1 of 3 | Official PIB HTML index and verified RSS (`1` automatic fallback) + retained verified snapshot + official PIB/RBI links. |
| IPO, NFO and calendar | 0 of 3 | Sandboxed Plenitude `/embed/ipo` & `/embed/results` + confirmed local schedule + official NSE, BSE & SEBI DRHP portals. |

1. Review [draft #228](https://github.com/reallakshman19/NWv-7/pull/228) and verify its checks on the exact head. Review the recorded source rights and operational results before an authorized merge.
2. After the GitHub Pages build completes, match the published manifest to the release SHA. Check the real OMR/INR row, source links, Data Health counts, and retained reference behavior on mobile and desktop. [Responsive proof workflow](https://github.com/reallakshman19/NWv-7/actions/workflows/market_vnext_responsive.yml)
3. Keep testing additional free/open deliveries against each exact instrument, venue, value type and cadence. For the optional USD/INR archive, confirm storage ownership, budget, retention rights, scheduled refresh and Pages access using the pilot in #227. The three-fallback target remains open for the series above.
