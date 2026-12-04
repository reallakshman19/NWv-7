# Market Today

**Market Today is the sole Market dashboard.** Open Markets directly; old preview bookmarks open the same dashboard. The workspace navigation still opens Indices, Funds, FX, Events, Portfolio, and other tools.
The canonical entry is `#/markets`. Old preview links are normalized without
dropping workspace or pair selection. Browser Back returns to Market Today.
BSE boards are in Indices, official releases are in Events, and the quick NAV
lookup is located in Funds. No data schema migration.

- The pulse uses the existing macro store and its qualified reference providers.
  Each card carries its own source date; the detail drawer shows attribution and
  a single-rate check. OMR/INR is labeled a peg estimate when a direct reference
  is not used. Expired rates do not silently carry forward.
- USD/INR history is read from the existing qualified history adapter on request
  (or displayed if already loaded). It shows actual dated samples with an exact
  rate table. No native index or share prices are invented to fill empty cards.
- The Today route has no automatic third-party widget loads. Watchlist and
  Portfolio are read-only summaries in Today. In particular, Today shows no
  portfolio total until mark and currency guardrails are addressed separately.
- Confirmed calendar records only; no new feed, provider, dependency, or service.

## Reproduce

1. `npm ci` and `npm run build`.
2. `node --test scripts/test_market_today_preview.mjs`.
3. Run `npx vite preview --host 127.0.0.1 --port 4173`.
4. With the existing Playwright Chromium installed, run
   `node scripts/test_market_today_browser.mjs`. Optional variables:
   `MARKET_PREVIEW_URL`, `MARKET_BROWSER_EXECUTABLE`, `MARKET_SCREENSHOT_DIR`.

The browser gate uses fixture responses, not live quotes. It exercises the
production bundle at desktop and mobile widths, including a failed refresh with
the original FX date retained, history failure/retry, keyboard focus recovery,
zero eager embeds, and Watchlist save/back/reload through the existing store.
Real Windows Chrome and Android/Opera review are separate from this gate.

## India benchmarks in Market pulse

Select NIFTY 50 or NIFTY BANK for a direct NSE Indices chart link. SENSEX and
BSE 500 also offer a TradingView end-of-day chart within the existing trend
panel. The provider frame is created only by the chart load button and removed
when hidden or when switching indices. The official chart stays available if
the provider is blocked. A frame load does not prove that price data rendered.
The app does not copy provider values into native cards or store them. Market
pulse no longer exposes CSV or reads or modifies legacy history keys. Switching
back to currencies retains the selected USD/INR history.
