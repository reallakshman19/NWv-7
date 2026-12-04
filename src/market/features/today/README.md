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

Each index has three external links in order: an official chart or chart
picker, a standalone chart or exchange quote board, and a historical
reference. For NSE, select the exact index on the exchange site; the app does
not assume URL preselection. For BSE, the dated factsheet is not a current quote.

BSE 500 puts its official external chart first, ahead of the optional in-app
TradingView preview. SENSEX retains its existing chart controls. Both previews
load only on explicit request, can be retried or hidden, and reset
when switching indices. The links stay available regardless of what the
provider frame displays. The app does not infer rendering success from a frame
load event or automatically navigate to another site.
The app does not copy provider values into native cards or store them. Market
pulse no longer exposes CSV or reads or modifies legacy history keys. Switching
back to currencies retains the selected USD/INR history.
