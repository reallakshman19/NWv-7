# Market_B

A market desk that runs on your own Windows PC and opens in your browser at `http://127.0.0.1:4310`. Nobody else can open it, and it can't place orders.

## Start it

1. Install Node.js LTS (22.13 or newer) from https://nodejs.org. You need about 2 GB of free space.
2. Double-click `run_market_b.bat` in this repository's folder. The first start takes a few minutes, because it gets the libraries and builds the page.
3. Your browser opens Market_B. Keep the black window open: closing it stops Market_B.
4. Go to **Data > Settings** and paste your Upstox Analytics Token. Make one in your Upstox account under Developer Apps > Analytics. Never put it in a chat, an email or a file in this folder.

Without a token you still get prices from NSE's own feed, a few minutes late, but no option chains, futures prices, order book or live stream.

## Good to know

| Question | Answer |
|---|---|
| Is everything connected? | Run `npm run market:b:check` in this folder. It asks every source once and prints OK or the reason. |
| Where is my data? | In `%LOCALAPPDATA%\Market_B`. A copy is made every night at 23:45 IST, and the newest 14 are kept. Restore one in **Data > Backup**. |
| Where is my token? | In `%LOCALAPPDATA%\Market_B\private`. It is never in a backup, a log or the browser. |
| When is all price history here? | Your lists and the indices take minutes. All NSE shares take three to four hours in the background, once. |
| Do alerts work with the browser closed? | They are recorded, but pop-ups and sound need one Market_B page open. |

## For developers

- `market-b/server/`: the program. `app.mjs` wires it up, and each source is one file in `sources/`.
- `src/market-b/`: the page. A new panel is a new entry in `panels/registry.js` and a case in `panels/Panel.jsx`.
- `npm run test:market:b` tests the program. `node --disable-warning=ExperimentalWarning scripts/test_market_b_browser.mjs` tests the page after `npm run market:b:build`.
- This repository is public. Tests use made-up prices only, and `scripts/test_market_b_private.mjs` fails if Market_B gets into the public build.
