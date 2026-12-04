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

Selecting an index opens its panel immediately below the four index cards,
before Currencies. SENSEX and BSE 500 can display provider-hosted end-of-day
levels, daily changes and a chart in the app after the visitor elects to show
BSE data. The widget uses the exact BSE symbols from TradingView's indices demo,
ordered with the selected index first. The app does not read or retain widget
values, and a loaded frame does not prove data rendered. The provider-hosted Plenitude Connect board displays NIFTY 50 and NIFTY BANK
levels and daily changes after opt-in. It is a reference, not a guaranteed
real-time feed, and does not supply an in-app NSE chart. Neither provider's
quote values are read by the application, cached, or republished.

The official chart, standalone chart or quote board, and dated reference are
secondary links. No CSV controls or automatic third-party connection were
added. Switching back to currencies retains the selected USD/INR history.
