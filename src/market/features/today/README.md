<!-- Historical storage namespace anonymized as legacy.*; current runtime uses its migrated namespace. -->
# Market Today

**Market Today is the sole Market dashboard.** Open Markets directly; old preview bookmarks open the same dashboard. The workspace navigation still opens Indices, Funds, FX, Events, Portfolio, and other tools.
The canonical entry is `#/markets`. Old preview links are normalized without
dropping workspace or pair selection. Browser Back returns to Market Today.
BSE boards are in Indices, official releases are in Events, and the quick NAV
lookup is located in Funds. No data schema migration.

- The pulse combines the existing macro store (ECB-derived USD/EUR/GBP + user-requested OMR/INR) and Option B's inline **India indices** strip (`Plenitude Connect` numeric quotes -> `TradingView BSE EOD` -> `Official NSE / BSE`), plus `SpotMetalsPanel` (`api.gold-api.com` + sandboxed fallbacks) and saved mutual funds hydration.
  Each card carries its own honest cadence badge (`LIVE`, `EOD`, `LAST TRADED`, `After Hours`, `Closed`, `CONNECT`, or `OFFLINE`) tied to actual observation freshness and the NSE 2026 regular session calendar (`09:15–15:30 IST`). Expired rates do not silently carry forward or show fake `LIVE` pulses.
- USD/INR history is read from the existing qualified history adapter on request (or displayed if already loaded). It shows actual dated samples with an exact rate table. No native index or share prices are invented to fill empty cards.
- **Optional live display**: a clean browser starts with `Live Feeds: Off`. Once enabled (`legacy.market.live-embeds.v1`), `MarketPulse` loads the sandboxed `Plenitude Connect` numeric index strip immediately (`sandbox="allow-scripts allow-same-origin allow-popups"`, `referrerPolicy="no-referrer"`). Toggling `Live Feeds: Off` unmounts all third-party iframes immediately and leaves zero external widget connections across reloads. Watchlist and Portfolio remain client-local summaries on Today without synthesizing unverified valuation totals on Overview.
- Confirmed calendar records only; no unverified scraped IPO counts or static JSON quote publication.

## Reproduce

1. `npm ci` and `npm run build`.
2. `node --test scripts/test_market_today_preview.mjs`.
3. Run `npx vite preview --host 127.0.0.1 --port 4173`.
4. With the existing Playwright Chromium installed, run
   `node scripts/test_market_today_browser.mjs`. Optional variables:
   `MARKET_PREVIEW_URL`, `MARKET_BROWSER_EXECUTABLE`, `MARKET_SCREENSHOT_DIR`.

The browser gate uses fixture responses, not live quotes. It exercises the production bundle at desktop and mobile widths (`1440px`, `390px`, `360px`), including the clean-load provider silence, opted-in sandboxed Plenitude numeric strip, and opt-out toggle (`0` iframes when `Off`), a failed refresh with the original FX date retained, history failure/retry, keyboard focus recovery, per-benchmark TradingView/Plenitude consent gating when opted out, and Watchlist save/back/reload through the existing store. Real Windows Chrome and Android/Opera review are separate from this gate.

## India benchmarks in Market pulse

`MarketPulse` shows inline `Plenitude Connect` benchmark quotes (`NIFTY 50`, `NIFTY BANK`, `BSE SENSEX`, `INDIA VIX`) alongside `Source 1: TradingView BSE EOD` and `Source 2: Official NSE / BSE`, plus per-benchmark chart buttons (`NIFTY 50`, `SENSEX`, `NIFTY BANK`, `BSE 500`) that open `IndexTrendDeck` immediately below the inline strip, before Currencies. Neither provider's DOM values are read by the application, cached, or republished. If a third-party iframe times out or errors out cleanly, fallback controls transition away from `LIVE` and offer immediate source switching or official exchange links.
