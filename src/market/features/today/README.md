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

Market pulse uses the existing headline index registry for NIFTY 50, SENSEX,
NIFTY BANK and BSE 500. The shared trend panel keeps the existing on-demand
USD/INR chart. On narrow layouts, use India indices / Currencies to switch
the card group and trend.

The current public feed does not authorize native index price or history.
The benchmark card and trend show this explicitly rather than borrowing a
different index, copying a widget value or drawing placeholder data. Official
references are links; the existing opt-in BSE provider board remains in the
Indices workspace and is not loaded by opening or switching Market pulse.

The built Today fixture exercises all four card identities, index-specific
official references, the absence of invented charts and eager provider
requests, and return to the loaded FX series without fetching it again.

### Import index closes

Market pulse → India indices → select a benchmark → import a UTF-8 CSV up to
256 KB. Download the template with the selected index ID and fill in the date
(YYYY-MM-DD) and close (decimal index points). Or use your own one-index CSV
with a header row: choose the date and close columns and the explicit date
format (YYYY-MM-DD or DD/MM/YYYY). If supplied, the canonical `instrument_id`
column must match the selected benchmark on every row.

At least two distinct dates are required. Only the latest 30 supplied dates
are charted; the app does not fill gaps or verify the exchange calendar.
**View exact closes** preserves decimal text. A failed import does not replace
the existing chart. A CSV file is never uploaded or saved as a file.

By default the chart is discarded on reload or leaving Market Today. **Remember
on this device** keeps only the plotted dates and closes per index in browser
storage. Uncheck it to remove the saved copy without clearing the chart you
are viewing. **Clear imported history** removes both. Nothing becomes a live
quote or changes any other Market page.
