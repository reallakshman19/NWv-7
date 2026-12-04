# Market Today preview

**Scope:** Market Revamp R01, first PR only. Open Markets, then **Try Market Today**.
The explicit route is `#/markets?view=overview&preview=today`. **Classic Market**
returns to the current default. Watchlist, Portfolio, Research, and Lab reuse the
existing workspaces. Browser Back returns to the preview. No data schema migration.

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
  Classic keeps its existing features.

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
Real Windows Chrome and Android/Opera review are separate from this gate. The PR
does not flip the Market default, merge, or deploy.
