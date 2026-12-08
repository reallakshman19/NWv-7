<!-- Historical storage namespace anonymized as legacy.*; current runtime uses its migrated namespace. -->
# News & Weather Market — Free/open-source-only decision

**Owner direction:** use free market-data sources. No paid market-data subscriptions or paid vendor integration. Optional providers are display-only or browser-direct as applicable. No formal vendor license review or redistribution rights are implied. Use `Live Feeds` to enable optional automatic feeds.

## Data rights are not the same as open-source software

NSE and BSE market data carries exchange/index licensing conditions. A scraper, a no-cost endpoint, TejHQ MIT pipeline, yfinance, Stooq download or copied AMFI NAV feed is not by itself an open-data redistribution license. The product will not publish static market prices from those feeds into repository or Pages snapshots (`public/data/*.json`).

- India Indices and Equity (Optional Browser Display): `Live Feeds` defaults to `Off` for a new browser (`legacy.market.live-embeds.v1` preserves an explicit choice). Enable it to display hosted benchmark numbers directly in sandboxed iframes (`sandbox="allow-scripts allow-same-origin allow-popups"`, `referrerPolicy="no-referrer"`) from [Plenitude Connect](https://www.plenitude.co.in/pages/tools/embed-widgets) (`/embed/indices`, `/embed/sectors`, `/embed/stock`, `/embed/market`) alongside optional TradingView BSE end-of-day cross-check displays (`BSE:SENSEX`, `BSE:BSE500`, and supported BSE equities). Neither embed's DOM values are extracted, scraped, cached, or republished by News & Weather, and runtime session badges track NSE 2026 regular IST hours (`09:15–15:30 IST`, Mon–Fri) + load state so closed or unreachable frames never masquerade as `LIVE`. NSE/BSE official links, BSE cross-check links, and local watchlist persistence remain primary fallbacks.
- Funds & Mutual Fund Benchmarks: preserve browser-direct `MFapi` searches, on-boot hydration of explicitly user-saved scheme codes (`12` max), 14-day windowed recovery, and optional sandboxed Plenitude `/embed/fund` display. Direct browser requests are not republished as static AMFI NAV snapshots. Retain source dates, check timestamps, and rate-limit cooldowns.
- Bullion Spot (Gold / Silver): Optional browser-direct `api.gold-api.com` (`XAU/USD`, `XAG/USD`) loads indicative USD spot on Commodities / Today when Live Feeds is enabled with 72-hour bounded retention (`LAST_TRADED` after 120s; never marked `LIVE` when stale) and sandboxed `Plenitude` / `GoldPrice.dev` / `TradingView OANDA` display recovery, alongside official IBJA & LBMA links.
- IPO/FPO & Results: combine sandboxed `Plenitude` `/embed/ipo` & `/embed/results` (when `Live Feeds` is enabled) with static confirmed event schedules and official NSE/BSE/SEBI public links. BSE HTTP 403 or unreachable frames show explicit unavailable/fallback UI, never zero confirmed issues.
- Currency: automatically fetches ECB-derived `USD/INR`, `EUR/INR`, and `GBP/INR` crosses via Frankfurter -> ECB SDMX -> AllRatesToday; `OMR/INR` remains user-requested through Frankfurter -> `@fawazahmed0/currency-api` (Cloudflare Pages CDN -> jsDelivr CDN, MIT open-source JSON) -> separate labeled `USD/INR × 2.6008` CBO peg estimate. Preserve original provider attribution across reloads and apply the 36-hour stale warning and 72-hour conversion cutoff.
- Economy: publish only PIB Finance and Statistics release IDs, attributed headlines, dates and canonical links. Use the public English release index first, then use official English RSS with the matching PIB release page to verify ministry, headline and original date. The PIB reuse policy covers its own material. Keep RBI and MoSPI as outbound links. A failed collection leaves the last validated feed on Pages.

## Public assets and operational safeguards

The branch replaces these four legacy public quote extracts with metadata-only quote-free files: `public/data/market_snapshot.json`, `public/data/mutual_fund_snapshot.json`, `public/data/market_source_health.json`, `public/data/market_metrics.json`. Market context and service ignore old quote caches in every build mode and return an explicit free-only status. The previous automatic job with Yahoo/AMFI source acquisition, git push to `main` and scheduled publication has been retired in this branch; the workflow now runs only local publisher regression tests without fetching data.

The change lives in a **draft PR** after #177, and has **not modified main, GitHub Pages or Cloudflare**. The earlier screenshots/tests used synthetic source fixtures; the new built-browser test must verify no static quote publication requests, no market quote proxy waterfall, user-initiated funds and currency work, watchlist reload and no 320 px overflow.

## Official references

- NSE rights policy: https://www.nseindia.in/static/market-data/nse-data-policy
- TejHQ data license caveat: https://huggingface.co/datasets/tejhq/indian-markets
- Frankfurter free MIT software license and underlying data terms: https://frankfurter.dev/license/
- ECB reuse terms: https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html
- Frankfurter ECB-derived USD/INR reference API: https://api.frankfurter.dev/v2/rate/usd/inr?providers=ecb
- PIB copyright policy: https://www.pib.gov.in/content/102_2_Copyright-Policy.aspx?lang=1&reg=30
- Frankfurter OMR/INR reference API: https://api.frankfurter.dev/v2/rate/omr/inr
- Frankfurter Central Bank of Oman provider: https://frankfurter.dev/providers/cbo/
- MFapi free API docs: https://www.mfapi.in/docs/
- TradingView free widget and attribution: https://www.tradingview.com/widget/
- TradingView widget market coverage (BSE EOD): https://www.tradingview.com/widget-docs/markets/asia-pacific/
- Official NSE indices: https://www.nseindia.com/market-data/live-market-indices
- Official NSE equities: https://www.nseindia.com/market-data/live-equity-market
- Official BSE issues: https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx

## Release criteria

Verify tests, build and browser behavior on the integrated candidate. All four public assets must contain **no copied quotes/NAV values**, and the scheduled Market Economy News Refresh must publish only the validated headline metadata feed. Preserve third-party attribution and honest source dates; TradingView independently renders its own widget and may be unavailable or subject to provider restrictions.
