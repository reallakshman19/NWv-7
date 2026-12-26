# Market(Desktop)

A market desk that runs on your own Windows PC and opens in your browser at `http://127.0.0.1:4310`. Nobody else can open it, and it can't place orders.

## Start it

1. Install Node.js LTS (22.13 or newer) from https://nodejs.org. You need about 2 GB of free space.
2. Double-click `run_market_b.bat` in this repository's folder. (Other people use the [download](../docs/operations/FAMILY_SITE.md) instead. It has everything ready.) The first start takes a few minutes, because it gets the libraries and builds the page.
3. Your browser opens Market(Desktop). Keep the black window open: closing it stops Market(Desktop).
4. Go to **Portfolio > Import** and bring in your trades. The page says how to get the file from Zerodha, and one PDF with all mutual funds from CAMS and KFintech.

**Upstox is optional.** Without it, prices come from NSE's own service, a few minutes late, gold bonds, property trusts and small firms included. There are no option chains, futures prices, order book, live stream, company figures, IPO list or FII/DII. To add those, make an Analytics Token in an Upstox account under Developer Apps > Analytics and paste it in **Data > Settings**. Never put it in a chat, an email or a file in this folder.

## Good to know

| Question | Answer |
|---|---|
| Is everything connected? | Run `npm run market:b:check` in this folder. It asks every source once and prints OK or the reason. |
| Where is my data? | In `%LOCALAPPDATA%\Market_B`. A copy is made every night at 23:45 IST, and the newest 14 are kept. Restore one in **Data > Backup**. |
| Where is my token? | In `%LOCALAPPDATA%\Market_B\private`. It is never in a backup, a log or the browser. |
| When is all price history here? | Your lists and the indices take minutes. All NSE shares take three to four hours in the background, once. |
| Why is yesterday missing in a minute chart? | Only if Market(Desktop) was off that day. Upstox adds a day's minutes to its history some hours after midnight, and Market(Desktop) then gets them by itself. |
| Do alerts work with the browser closed? | They are recorded, but pop-ups and sound need one Market(Desktop) page open. Phone alerts don't. |
| Can alerts reach my phone? | Yes, through the free ntfy app. Turn it on in **Alerts > Channels** and follow the steps there. The PC has to be on. |
| How do I bring in all my mutual funds? | With the detailed statement of CAMS and KFintech, one PDF for all fund houses. **Portfolio > Import** says how to get it. The PDF is opened in the page, and its password isn't kept. |
| Does it need Claude? | No. It asks every source directly, so a Claude plan that ends or a connector that is down changes nothing. |
| What if a source stops? | The next one takes over by itself, and the top line says so. **Data > Sources** shows who is in use now and who comes next. |
| Can I get the day in a few lines? | Yes, in the panel **The day in brief**. **Alerts > Channels** also sends it to your phone after NSE closes, without anything you own in it. |
| Would a scan have made money? | Open it in **Day trade > Scanners** or **Invest > Screener** and press **Test on past prices**. It uses daily prices, so conditions such as VWAP or P/E are left out. |

## Make it yours

- **Desk > Customize:** add, move, resize and link panels, and keep as many layouts as you like. **Own window** opens a panel by itself, for a second monitor.
- **Under every table:** Export gives CSV or JSON. The larger tables also let you choose columns, add a column with your own formula, and set colours.
- **Data > Export:** writes the tables you choose to files every trading day. It also saves your whole set-up as one file.
- **Data > Settings:** theme, row height, keys of your own, speed, and which source to ask first.
- `/` finds a share, fund, page or command. `1` to `9` open the tabs, and `?` lists all keys.

## Share lists with others

**Data > Shared** shows the lists, scans and layouts that someone shared with you, and adds a copy when you ask. It also writes the text for sharing your own: names and rules only, never amounts, trades or notes.

## Your old records

On the public site, open **Settings > Market records** and save the backup file. In Market(Desktop), use **Data > Backup > Import from Settings > Market records**. You see what will be added first, and **Take back** removes an import again. Trades, saved funds, lists and notes come over. The cash plan and stored price files don't.

## When something goes wrong

| What you see | What to do |
|---|---|
| "Market(Desktop) stopped" on the page | Start `run_market_b.bat` again. The page goes on by itself. After an error the program restarts itself within seconds. |
| The PC slept, restarted or was offline | Nothing. Prices come back, and missed days and minutes are filled in. Only order books and option chains of that time are lost. |
| "Upstox refused the token" | Make a new one and paste it in **Data > Settings**. Prices come from NSE's feed until then. |
| "NSE does not answer" or "No price source answers" | Nothing. The last prices stay, with their time, and new ones come as soon as a source answers. **Data > Sources** says why. |
| "The disk is full" | Free some space. What was kept before is still there, and Market(Desktop) goes on by itself. |
| Moving to another PC | Install Market(Desktop) there, copy a file from the `backups` folder into the same folder there, and restore it in **Data > Backup**. Then paste your token again. |
| Something looks wrong after a change | **Data > Backup > Restore**. The state from before is kept beside it, in the file ending in `.before-restore`, until the next restore. |

## Tax figures

They are an estimate with rates you can edit. Surcharge, cess, the 31 January 2018 price rule and intraday trades are not worked out separately. Check with a tax adviser before you file.

## For developers

- `market-b/server/`: the program. `app.mjs` wires it up, and each source is one file in `sources/`.
- `src/market-b/`: the page. A new panel is a new entry in `panels/registry.js` and a case in `panels/Panel.jsx`.
- `node scripts/pack_market_desktop.mjs <folder>` makes the download after `npm run market:b:build`. `newer.mjs` tells a downloaded copy about a newer one, and `shared.mjs` reads the shared lists.
- `npm run test:market:b` tests the program. `node --disable-warning=ExperimentalWarning scripts/test_market_b_browser.mjs` tests the page after `npm run market:b:build`.
- This repository is public. Tests use made-up prices only, and `scripts/test_market_b_private.mjs` fails if Market(Desktop) gets into the public build.
