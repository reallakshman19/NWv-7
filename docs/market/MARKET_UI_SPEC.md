# Market_S and Market_B: screens

The agreed look of every tab and sub-tab. All figures are made-up samples.

- **Market_S** is the public page at `#/market-s`, for phone and desktop.
- **Market_B** is a private desktop app that runs on the owner's PC. How to start it is in `market-b/README.md`.
- A **widget** (`W:`) is a box the provider hosts. The page shows it but can't read the numbers in it.

## Market_S tabs

| Tab | Sub-tabs | Replaces |
|---|---|---|
| Today | none | Dashboard |
| Indices | India, Sectors, World | Indices |
| Stocks | My list, Research, Screener | Equity |
| Funds | My funds, Find, Compare | Mutual funds |
| Currency | Rates, Gold and energy, Crypto and economy | Currency |
| News | Headlines, IPO, Calendar | News & IPO |
| Portfolio | Holdings, Calculators | Portfolio, Investment lab |
| Status (a pop-up, not a tab) | none | Data health |

Reports and Instrument catalogue are file tools, so they move to Market_B. Addresses look like `#/market-s?tab=funds&sub=find&key=122639`. Every sub-tab is drawn below.

## Old Market addresses

Market and Market_New are no longer in the menu. Their links and bookmarks open the matching Market_S tab, and a link to one stock or fund keeps it.

| Old view (`#/markets` or `#/market-new`) | Opens |
|---|---|
| overview, indices, equity, funds, portfolio | Today, Indices, Stocks, Funds, Portfolio |
| currency-macro, currency | Currency |
| ipo-events | News > IPO |
| lab | Portfolio > Calculators |
| health | Status |
| reports, catalog | Settings > Market records |

Both old pages stay at `#/market-old` and `#/market-classic` until Market_B replaces their report tools.

## Market_S layout rules

- **Numbers first.** The first phone screen shows three rates from the page itself and NIFTY, Bank NIFTY and VIX in the widget.
- **One failure, one line.** No "Unavailable" cards. The old value stays, with its time, and the next source takes over. See [When something fails](#when-something-fails).
- **Honest times.** Every number shows its source's own time. "Live" appears only when that time is under 2 minutes old.
- **Two levels at most:** tab, then sub-tab. On phones the tabs are one row that scrolls sideways.
- **Consistent look:** four text sizes (12, 14, 18, 28), one font, the app's light and dark themes, tap targets of at least 44 px on phones. Gains and losses show a sign as well as a colour.
- **No jumping.** Each widget reserves its measured height (on a phone: 370 px for 3 indices, 640 px for 8), then follows the provider's own size message.
- **Light on phones.** Widgets load as you reach them, with at most 3 active on a phone and 6 on desktop. Four seconds after the first tab, the files of the other tabs follow, about 60 KB in all. Not for a reader who asked the browser to save data.
- **Short pages.** Today fits in 3 phone screens, everything else in 4.
- **No file controls anywhere.** A test fails the build if a save, download, CSV, export, import or backup control appears.

## Market_S screens

```text
KEY   [Button]   *Selected*   (o) on   ( ) off   ~~~ trend line   > opens more   v list
      W:      provider widget: loads itself, our page can't read it
      @15:30  the source's own time
      Desktop on the left, phone on the right. All figures are samples.
```

**A0. Frame around every tab.** The top line says whether NSE is open and when it opens next. The bottom line names any number that is older than it should be. The tab row and [@], the one Refresh button, stay in view while the page scrolls. It renews only the open view and turns until the new figures are there. Each provider box also has its own [Reload]. A slow box says "Still loading" and shows its figures even when they need up to 45 seconds.

```text
+-------------------------------------------------------------------+  +------------------------------+
| Market_S      NSE closed. Opens Wed 09:15 IST                     |  | Market_S                     |
| *Today*  Indices  Stocks  Funds  Currency  News  Portfolio    [@] |  | NSE closed. Opens Wed 09:15  |
+-------------------------------------------------------------------+  | *Today* Indices Stocks > [@] |
| (tab content)                                                     |  +------------------------------+
+-------------------------------------------------------------------+  | (tab content)                |
| 14 of 15 sources OK. Gold: showing 15:02       [Retry]   [Status] |  +------------------------------+
+-------------------------------------------------------------------+  | 14/15 sources OK    [Status] |
                                                                       +------------------------------+
```

**A1. Today.** Opens first. Tap any rate, fund, headline or date to go to its tab. With no funds added, that box offers [Find a fund]. On a phone, SENSEX is under Indices.

```text
+-------------------------------------------------------------------+  +------------------------------+
| USD/INR 92.50 +0.1%  OMR/INR 240.10 +0.1%  Gold 10,700/g -0.8%    |  | USD/INR   OMR/INR   Gold /g  |
| ~~~~~~ 30 days       ~~~~~~ 30 days        24K @15:31             |  | 92.50     240.10    10,700   |
+---------------------------------+---------------------------------+  | +0.1%     +0.1%     -0.8%    |
| W: INDICES @15:30               | W: BREADTH, MOVERS @15:30       |  +------------------------------+
|    NIFTY 50   24,000.00  -0.4%  |  600 up ###---- 1,500 down      |  | W: INDICES @15:30            |
|    Bank NIFTY 60,000.00  -0.3%  |  GAINERS       LOSERS           |  |  NIFTY 50  24,000.00  -0.4%  |
|    India VIX      13.00  -2.0%  |  ABC +9.9%     XYZ -9.9%        |  |  Bank      60,000.00  -0.3%  |
| W: SENSEX, last close           |  DEF +8.1%     UVW -8.4%        |  |  VIX           13.00  -2.0%  |
|    SENSEX     80,000.00  -0.4%  | (its SENSEX line can lag)       |  +- first screen ends here -----+
+---------------------------------+---------------------------------+  | MY FUNDS, NAV 21 Dec         |
| MY FUNDS, NAV 21 Dec            | HEADLINES                       |  | Flexi Cap   96.40  -0.1%   > |
| Flexi Cap     96.40  -0.1%    > | 15:27 Headline text...        > |  | Index 50    41.10  +0.2%   > |
| Index 50      41.10  +0.2%    > | 15:04 Headline text...        > |  +------------------------------+
| Small Cap    180.20  -0.6%    > | 14:40 Headline text...        > |  | W: BREADTH, MOVERS @15:30    |
+---------------------------------+---------------------------------+  |  600 up ###---- 1,500 down   |
| COMING UP   3 IPOs close today >   1 result >   Holiday 25 Dec    |  |  ABC +9.9%    XYZ -9.9%      |
+-------------------------------------------------------------------+  +------------------------------+
                                                                       | 15:27 Headline text...     > |
                                                                       | 15:04 Headline text...     > |
                                                                       | 3 IPOs close today         > |
                                                                       +------------------------------+
```

**A2. Indices > India.** Pick up to 8 indices, remembered in this browser. When NSE is closed the box shows the last close.

```text
+-------------------------------------------------------------------+  +------------------------------+
| *India*   Sectors   World                                         |  | *India*  Sectors  World      |
+---------------------------------+---------------------------------+  +------------------------------+
| W: NSE INDICES @15:30           | W: SENSEX CHART, last close     |  | W: NSE INDICES @15:30        |
|    NIFTY 50     24,000.00 -0.4% |  80,000.00  -0.4%               |  |  NIFTY 50   24,000.00 -0.4%  |
|    Bank NIFTY   60,000.00 -0.3% |      /\   /\/\                  |  |  Bank       60,000.00 -0.3%  |
|    Next 50      70,000.00 -0.7% |  /\_/  \_/    \_                |  |  Next 50    70,000.00 -0.7%  |
|    Midcap 150   22,000.00 -0.8% |  [1D] [1M] [1Y] [5Y]            |  |  Midcap 150 22,000.00 -0.8%  |
|    Smallcap 250 17,000.00 -1.0% |---------------------------------|  |  ...4 more                   |
|    NIFTY 500    23,000.00 -0.6% | SESSION                         |  +------------------------------+
|    NIFTY IT     32,000.00 -0.2% | Pre-open 09:00, open 09:15      |  | W: SENSEX, last close        |
|    Financials   28,000.00 -0.6% | Close 15:30, auction to 15:40   |  |      /\   /\/\               |
| [Choose up to 8]                | Next holiday Fri 25 Dec         |  |  /\_/  \_/    \_             |
+---------------------------------+---------------------------------+  |  [3M] [1Y] [5Y] [All]        |
| Blank or wrong?  [Try another source]  [Open NSE page]            |  +------------------------------+
+-------------------------------------------------------------------+  | Next holiday Fri 25 Dec      |
                                                                       | [Other source] [NSE page]    |
                                                                       +------------------------------+
```

**A3. Indices > Sectors.** Today's sectors come first, because the heatmap always shows the previous close.

```text
+-------------------------------------------------------------------+  +------------------------------+
| India   *Sectors*   World                                         |  | India  *Sectors*  World      |
+---------------------------------+---------------------------------+  +------------------------------+
| W: SECTORS TODAY @15:30         | W: HEATMAP, previous close      |  | W: SECTORS TODAY @15:30      |
|    Healthcare      +0.3%  70 up | [NIFTY 50] [Bank NIFTY]         |  |  Healthcare   +0.3%  70 up   |
|    IT              -0.2%  10 up | +-------+------+-----+---+      |  |  IT           -0.2%  10 up   |
|    Metals          -0.4%   8 up | | AAA   | BBB  | CCC | D |      |  |  Metals       -0.4%   8 up   |
|    Autos           -0.5%   8 up | | +0.3  | -1.0 | +1.5|   |      |  |  Autos        -0.5%   8 up   |
|    Financials      -0.7%  60 up | +---+---+--+---+--+--+---+      |  |  ...8 more                   |
|    Capital goods   -1.2%  30 up | |   |      |      |      |      |  +------------------------------+
|    Telecom         -1.5%   2 up | +---+------+------+------+      |  | W: HEATMAP, previous close   |
|    ...5 more                    | Dated by the provider           |  |  [NIFTY 50] [Bank NIFTY]     |
+---------------------------------+---------------------------------+  |  +------+-----+-----+---+    |
                                                                       |  | +0.3 | -1.0| +1.5|   |    |
                                                                       |  +------+-----+-----+---+    |
                                                                       +------------------------------+
```

**A4. Indices > World.** US and UK prices come from a broker's feed, so they can differ slightly from the exchange's own. If TradingView does not answer, the box shows Plenitude's commodities and says so.

```text
+-------------------------------------------------------------------+  +------------------------------+
| India   Sectors   *World*                                         |  | India  Sectors  *World*      |
+---------------------------------+---------------------------------+  +------------------------------+
| W: WORLD PRICES                 | MARKET CLOCK, your time         |  | W: WORLD PRICES              |
|    S&P 500       7,300.0  -0.3% | Tokyo      closed               |  |  S&P 500    7,300.0  -0.3%   |
|    Nasdaq 100   27,500.0  -1.1% | London     open to 20:30        |  |  Nasdaq    27,500.0  -1.1%   |
|    Dow          49,800.0   0.0% | New York   opens 18:30          |  |  Dow       49,800.0   0.0%   |
|    Nikkei       61,000.0  +1.6% | Mumbai     opens 07:45          |  |  Nikkei    61,000.0  +1.6%   |
|    DAX          25,700.0  +1.3% |---------------------------------|  |  ...4 more                   |
|    FTSE 100     10,700.0  +0.1% | W: MARKET NEWS                  |  +------------------------------+
|    Gold          3,600.0  -0.8% |  Headline text...             > |  | MARKET CLOCK, your time      |
|    Brent            90.0  +0.9% |  Headline text...             > |  | London     open to 20:30     |
+---------------------------------+---------------------------------+  | New York   opens 18:30       |
                                                                       | Mumbai     opens 07:45       |
                                                                       +------------------------------+
```

**A5. Stocks > My list.** Uses your existing watchlist and notes. Picking a row changes the price card beside it. On a phone the card opens under the row. A stock listed only on NSE is blank in the first box, so use its price card.

```text
+-------------------------------------------------------------------+  +------------------------------+
| *My list*   Research   Screener      [Find a stock: name, symbol] |  | *My list* Research Screener  |
+---------------------------------+---------------------------------+  | [Find a stock              ] |
| W: MY LIST, BSE last close      | W: SELECTED, NSE @13:30         |  +------------------------------+
|    RELIANCE   1,200.0   -0.7%   |  RELIANCE                       |  | W: MY LIST, BSE last close   |
|    INFY       1,700.0   +1.5%   |  1,200.00   -1.0%               |  |  RELIANCE  1,200.0  -0.7%    |
|    HDFCBANK   1,000.0   +0.3%   |  52-week 1,100 - 1,600          |  |  INFY      1,700.0  +1.5%    |
|---------------------------------|---------------------------------|  |  HDFCBANK  1,000.0  +0.3%    |
| MY NOTES       Target           | Buy below 1,150                 |  +------------------------------+
| (o) RELIANCE    1,500           | Target 1,500                    |  | RELIANCE  target 1,500     > |
| ( ) INFY        2,000           | [Edit]  [Remove]                |  | INFY      target 2,000     > |
| ( ) HDFCBANK    1,250           | [Open research >]               |  | HDFCBANK  target 1,250     > |
+---------------------------------+---------------------------------+  | (tap: today's price card,    |
                                                                       |  my note, research)          |
                                                                       +------------------------------+
```

**A5b. Shared lists.** Under Stocks > My list and under Funds > My funds, only when the owner shares something. Everything in a list is named before it is added, and nothing already there changes.

```text
+-------------------------------------------------------------------+  +------------------------------+
| SHARED LISTS                                                      |  | SHARED LISTS                 |
| Picked by the person who runs this site. Not advice.              |  | Picked by the person who ... |
| Large companies                                [Add 2 to mine]    |  | Large companies              |
| Reliance Industries, Infosys, HDFC Bank                           |  | Reliance Industries, Infosys |
| Banks                                          All in your list   |  | [Add 2 to mine]              |
+-------------------------------------------------------------------+  +------------------------------+
```

**A6. Stocks > Research.** The address keeps the symbol, so a page can be bookmarked. On a phone one score box shows at a time.

```text
+-------------------------------------------------------------------+  +------------------------------+
| My list   *Research*   Screener      [Find a stock: name, symbol] |  | My list *Research* Screener  |
+-------------------------------------------------------------------+  | [Find a stock              ] |
| RELIANCE  Reliance Industries      [Add to my list]  [NSE]  [BSE] |  +------------------------------+
| W: PRICE, NSE @13:30            | W: CHART, BSE                   |  | RELIANCE       [Add to list] |
|    1,200.00   -1.0%             |        /\    /\/\               |  | W: PRICE, NSE @13:30         |
|    P/E 22.0   P/B 2.0           |     /\/  \__/    \              |  |  1,200.00   -1.0%            |
|    52-week 1,100 - 1,600        |  [1D] [1M] [1Y] [5Y] [All]      |  |  52-week 1,100 - 1,600       |
| W: SCORES                       | W: CHECK BEFORE YOU BUY         |  | W: CHART, BSE                |
|    Quality 60 Value 45 Trend 50 |  12 good, 11 bad                |  |       /\    /\/\             |
| W: STRENGTHS, WEAKNESSES        | W: TECHNICALS, end of day       |  |    /\/  \__/    \            |
|    10 S    6 W    3 O    1 T    |  RSI 45, below 50-day line      |  |  [3M] [1Y] [5Y] [All]        |
+---------------------------------+---------------------------------+  +------------------------------+
| MY NOTE   Buy below 1,150. Target 1,500.                   [Edit] |  | *Scores* SWOT Checks Trend   |
+-------------------------------------------------------------------+  | W: SCORES                    |
                                                                       |  Quality 60  Value 45        |
                                                                       +------------------------------+
                                                                       | Target 1,500          [Edit] |
                                                                       +------------------------------+
```

**A7. Stocks > Screener.** The filters belong to the provider, so they reset on refresh.

```text
+-------------------------------------------------------------------+  +------------------------------+
| My list   Research   *Screener*                                   |  | My list Research *Screener*  |
+-------------------------------------------------------------------+  +------------------------------+
| W: NSE MOVERS @15:30, companies worth Rs 300 crore or more        |  | W: NSE MOVERS @15:30         |
|    GAINERS  DEF +9.9%  GHI +8.1%    LOSERS  XYZ -9.9%  UVW -8.4%  |  |  GAINERS       LOSERS        |
+-------------------------------------------------------------------+  |  DEF +9.9%     XYZ -9.9%     |
| W: INDIA SCREENER, BSE stocks          [Top gainers v]  [Filters] |  |  GHI +8.1%     UVW -8.4%     |
|    Ticker    Price     Chg    Volume    Value    P/E  Sector      |  |  JKL +7.7%     RST -8.0%     |
|    AAA        12.1  +20.0%    320.0K        -      -  Textiles    |  +------------------------------+
|    BBB        24.6  +20.0%     25.0K        -      -  Trade       |  | W: INDIA SCREENER  (swipe >) |
|    CCC       310.4  +12.4%      1.2M  5,200Cr   18.2  Chemicals   |  |  Ticker    Price     Chg     |
+-------------------------------------------------------------------+  |  AAA        12.1  +20.0%     |
| For your own rules and alerts, use Market_B                       |  |  BBB        24.6  +20.0%     |
+-------------------------------------------------------------------+  |  CCC       310.4  +12.4%     |
                                                                       +------------------------------+
```

**A8. Funds > My funds.** Tap a fund for its chart and returns. The 3-year figure is a yearly average.

```text
+-------------------------------------------------------------------+  +------------------------------+
| *My funds*   Find   Compare                      [Sort: 1 year v] |  | *My funds*  Find  Compare    |
+-------------------------------------------------------------------+  | [Sort: 1 year v]             |
| Fund         NAV    Date     1D     1M     1Y  3Y a yr  30 days   |  +------------------------------+
| Flexi Cap  96.40  21 Dec  -0.1%  +0.8%  +2.1%   +11.7%  ~~~~~~    |  | Flexi Cap            96.40   |
| Index 50   41.10  21 Dec  +0.2%  +0.4%  +1.0%   +10.2%  ~~~~~~    |  | 21 Dec -0.1%  1Y +2.1% ~~~ > |
| Small Cap 180.20  21 Dec  -0.6%  -1.2%  -3.4%   +15.1%  ~~~~~~    |  | Index 50             41.10   |
| ...up to 12.  Next NAV update 18:05 IST                           |  | 21 Dec +0.2%  1Y +1.0% ~~~ > |
+---------------------------------+---------------------------------+  | Small Cap           180.20   |
| FLEXI CAP, direct, growth       | RETURNS   Fund   NIFTY fund     |  | 21 Dec -0.6%  1Y -3.4% ~~~ > |
|          /\    /\/\__/          | 1 year   +2.1%    +1.0%         |  +------------------------------+
|     __/\/  \__/                 | 3 years +11.7%   +10.2%         |  | (tap: chart and returns)     |
| [1M] [6M] [1Y] [3Y] [5Y] [All]  | Worst fall -18%, 2025           |  | Next NAV update 18:05 IST    |
+---------------------------------+---------------------------------+  +------------------------------+
```

**A9. Funds > Find.** Search starts after three letters and covers every Indian scheme MFapi lists.

```text
+-------------------------------------------------------------------+  +------------------------------+
| My funds   *Find*   Compare                                       |  | My funds  *Find*  Compare    |
+-------------------------------------------------------------------+  | [flexi cap                 ] |
| [flexi cap          ] [House v] [Category v] (o) Direct only      |  | [House v] [Category v]       |
| 38 found                        | FLEXI CAP, direct, growth       |  | (o) Direct only              |
| Flexi Cap Fund, direct        > | NAV 96.40  21 Dec  -0.1%        |  +------------------------------+
| Flexi Cap Fund, regular       > |       /\   /\/\__/              |  | Flexi Cap Fund, direct     > |
| Focused Flexi, direct         > |  __/\/  \_/                     |  | Flexi Cap Fund, regular    > |
| Flexi Cap FoF, direct         > | 1Y +2.1%   3Y +11.7%            |  | Focused Flexi, direct      > |
| ...                             | [Add to my funds] [Compare]     |  +------------------------------+
+---------------------------------+---------------------------------+  | (tap: NAV, chart, returns,   |
                                                                       |  [Add to my funds])          |
                                                                       +------------------------------+
```

**A10. Funds > Compare.** Worked out on the page from NAV history. The address keeps the chosen funds.

```text
+-------------------------------------------------------------------+  +------------------------------+
| My funds   Find   *Compare*                                       |  | My funds  Find  *Compare*    |
+-------------------------------------------------------------------+  | [A Flexi x] [B Index x] [+]  |
| [A Flexi Cap x]  [B Index 50 x]  [C Small Cap x]  [+ Add], max 4  |  +------------------------------+
| All start at 100                |              A     B     C      |  |  130 |          __A__/       |
|  130 |              __A__/      | 1 year     +2%   +1%   -3%      |  |  115 |   _/\__/~~B~~~        |
|  115 |     __/\__/~~~B~~~~      | 3 yrs a yr +12%  +10%  +15%     |  |  100 |__/                    |
|  100 |____/   ______C_____      | Worst fall -18%  -16%  -28%     |  |  [1Y] [3Y] [5Y]              |
| [1Y] [3Y] [5Y] [Max]            | Ups, downs 12%   13%   19%      |  +------------------------------+
+---------------------------------+---------------------------------+  |               A      B       |
| Rs 10,000 a month for 3 years (paid in 3,60,000) would now be     |  | 1 year       +2%    +1%      |
| A 4,28,000        B 4,19,000        C 4,52,000                    |  | 3 yrs a yr  +12%   +10%      |
+-------------------------------------------------------------------+  | Worst fall  -18%   -16%      |
                                                                       +------------------------------+
                                                                       | Rs 10,000 a month, 3 years   |
                                                                       | A 4,28,000   B 4,19,000      |
                                                                       +------------------------------+
```

**A11. Currency > Rates.** These rates change once a day. The widget shows the moving market rate. Pairs can be added, removed and reordered.

```text
+-------------------------------------------------------------------+  +------------------------------+
| *Rates*   Gold and energy   Crypto and economy                    |  | *Rates*  Gold  Crypto        |
+-------------------------------------------------------------------+  +------------------------------+
| Pair       Rate     1D   30 days   Low    now    High   Date      |  | [ 100 ] [OMR v]       [Swap] |
| OMR/INR  240.10  +0.1%   ~~~~~~~   238.9 [---o--] 241.5  22 Dec   |  | = 24,010 INR                 |
| USD/INR   92.50  +0.1%   ~~~~~~~    92.0 [--o---]  92.9  22 Dec   |  | Not a bank's rate            |
| EUR/INR   98.90  +0.3%   ~~~~~~~    97.8 [----o-]  99.2  22 Dec   |  +------------------------------+
| GBP/INR  118.00  -0.1%   ~~~~~~~   117.1 [--o---] 119.4  22 Dec   |  | OMR/INR  240.10  +0.1%  ~~~  |
| [+ Add a currency]                                                |  | USD/INR   92.50  +0.1%  ~~~  |
+---------------------------------+---------------------------------+  | EUR/INR   98.90  +0.3%  ~~~  |
| CONVERT                         | W: MARKET RATE                  |  | GBP/INR  118.00  -0.1%  ~~~  |
| [ 100 ] [OMR v] = 24,010 INR    |  USD/INR   92.70  +0.4%         |  | [+ Add a currency]           |
| [Swap]  Not a bank's rate       |  OMR/INR  239.70  +0.1%         |  +------------------------------+
+---------------------------------+---------------------------------+  | W: MARKET RATE               |
                                                                       |  USD/INR   92.70  +0.4%      |
                                                                       +------------------------------+
```

**A12. Currency > Gold and energy.** INR, OMR and USD side by side. On a phone, tap a metal to see all three.

```text
+-------------------------------------------------------------------+  +------------------------------+
| Rates   *Gold and energy*   Crypto and economy                    |  | Rates  *Gold*  Crypto        |
+-------------------------------------------------------------------+  +------------------------------+
|                  INR          OMR         USD      1D   Time      |  | Gold 24K        10,700 INR/g |
| Gold 24K    10,700/g      44.50/g    3,600/oz   -0.8%  15:31      |  | -0.8% @15:31     44.50 OMR/g |
| Gold 22K     9,810/g      40.80/g           -   -0.8%  15:31      |  | Gold 22K         9,810 INR/g |
| Silver   1,22,500/kg       509/kg     41.2/oz   -1.4%  15:31      |  | Silver      1,22,500 INR/kg  |
| Platinum     3,870/g      16.10/g    1,300/oz   -0.5%  15:31      |  | Platinum         3,870 INR/g |
| Copper      1,090/kg      4.54/kg     5.35/lb       -  15:31      |  | World price, no duty or GST  |
| World price. Shops add duty, GST and making charges.              |  +------------------------------+
+---------------------------------+---------------------------------+  | MY GOLD  [ 50 ] g  [22K v]   |
| MY GOLD                         | W: ENERGY @15:20                |  | = 4,90,500 INR               |
| [ 50 ] g  [22K v]               |  Brent crude  8,300/barrel      |  | = 2,040 OMR                  |
| = 4,90,500 INR = 2,040 OMR      |  Natural gas    330             |  +------------------------------+
+---------------------------------+---------------------------------+  | W: ENERGY @15:20             |
                                                                       |  Brent crude  8,300/barrel   |
                                                                       +------------------------------+
```

**A13. Currency > Crypto and economy.** Coins can be added. Each economy figure shows its own date and opens its source.

```text
+-------------------------------------------------------------------+  +------------------------------+
| Rates   Gold and energy   *Crypto and economy*                    |  | Rates  Gold  *Crypto*        |
+---------------------------------+---------------------------------+  +------------------------------+
| CRYPTO @15:31     [INR] USD     | ECONOMY                         |  | Bitcoin   42,00,000  +0.1%   |
| Bitcoin    42,00,000    +0.1%   | RBI rate     6.00%   18 Dec     |  | Ethereum   2,70,000  -0.4%   |
| Ethereum    2,70,000    -0.4%   | US rate      4.00%   18 Dec     |  | Solana       11,000  +1.2%   |
| Solana        11,000    +1.2%   | Inflation    4.0%    2025       |  | [INR] USD            @15:31  |
| [+ Add a coin]                  | GDP growth   6.5%    2025       |  +------------------------------+
+---------------------------------+---------------------------------+  | RBI rate     6.00%   18 Dec  |
| OFFICIAL RELEASES                                                 |  | US rate      4.00%   18 Dec  |
| 14 Dec  Consumer prices, November             Statistics        > |  | Inflation    4.0%    2025    |
| 15 Dec  Labour force survey, November         Statistics        > |  | GDP growth   6.5%    2025    |
+-------------------------------------------------------------------+  +------------------------------+
                                                                       | 14 Dec Consumer prices     > |
                                                                       +------------------------------+
```

**A14. News > Headlines.** Filters narrow the list without fetching again. "Mine" shows stories that name your stocks or funds.

```text
+-------------------------------------------------------------------+  +------------------------------+
| *Headlines*   IPO   Calendar                    [Search news    ] |  | *Headlines*  IPO  Calendar   |
+-------------------------------------------------------------------+  | [All] [Markets] [Economy]  > |
| [All] [Markets] [Economy] [Gold, oil] [Funds] [Mine] [Official]   |  +------------------------------+
| 15:27  Headline text goes here on one or two lines  Pulse       > |  | Headline text goes here on   |
| 15:04  Headline text goes here                 Mint, +2 more    > |  | one or two lines             |
| 14:40  Headline text goes here                 BusinessLine     > |  | 15:27  Pulse               > |
| 13:55  RBI press release title                 RBI              > |  +------------------------------+
| ...                                                               |  | Headline text goes here      |
+-------------------------------------------------------------------+  | 15:04  Mint, +2 more       > |
| One story from several outlets shows once. 6 off-topic hidden.    |  +------------------------------+
+-------------------------------------------------------------------+  | RBI press release title      |
                                                                       | 13:55  RBI                 > |
                                                                       +------------------------------+
```

**A15. News > IPO.** The provider's list comes first, with the official pages below it.

```text
+-------------------------------------------------------------------+  +------------------------------+
| Headlines   *IPO*   Calendar                                      |  | Headlines  *IPO*  Calendar   |
+---------------------------------+---------------------------------+  +------------------------------+
| W: OPEN NOW @15:25              | W: UPCOMING                     |  | W: OPEN NOW @15:25           |
|    Company A        main board  |  Company D      main board      |  |  Company A      main board   |
|    closes today    12.0x bids   |  28 to 30 Dec                   |  |  closes today   12.0x bids   |
|    Company B       small firm   |  Rs 100 - 110, lot 100          |  |  Company B      small firm   |
|    closes 23 Dec    0.9x bids   |  ...                            |  |  closes 23 Dec   0.9x bids   |
+---------------------------------+---------------------------------+  +------------------------------+
| OFFICIAL  [NSE issues] [BSE issues] [SEBI filings] [AMFI NFOs]    |  | W: UPCOMING                  |
| Bids above 1x mean more was asked for than is on offer.           |  |  Company D    28 to 30 Dec   |
+-------------------------------------------------------------------+  |  Rs 100 - 110, lot 100       |
                                                                       +------------------------------+
                                                                       | [NSE] [BSE] [SEBI] [AMFI]    |
                                                                       +------------------------------+
```

**A16. News > Calendar.** The holidays are NSE's own list for 2026 and 2027. From 2028 on, the page says when a year is missing.

```text
+-------------------------------------------------------------------+  +------------------------------+
| Headlines   IPO   *Calendar*                                      |  | Headlines  IPO  *Calendar*   |
+-------------------------------------------------------------------+  +------------------------------+
| MARKET DAYS                                                       |  | Fri 25 Dec  NSE closed       |
| Fri 25 Dec  NSE closed, Christmas   Tue 29 Dec  monthly expiry    |  | Tue 29 Dec  monthly expiry   |
| Tue 26 Jan  NSE closed, Republic Day                              |  +------------------------------+
+----------------------------------+--------------------------------+  | W: RESULTS THIS WEEK         |
| W: RESULTS THIS WEEK             | W: ECONOMIC EVENTS, India, US  |  |  Tue 22  Company E           |
|    Tue 22   Company E            |  23 Dec  US GDP, final         |  |  Wed 23  Company F, G        |
|    Wed 23   Company F, Company G |  05 Jan  US factory index      |  +------------------------------+
|    Thu 24   Company H            |  07 Jan  India GDP estimate    |  | W: ECONOMIC EVENTS           |
+----------------------------------+--------------------------------+  |  23 Dec  US GDP, final       |
                                                                       |  07 Jan  India GDP           |
                                                                       +------------------------------+
```

**A17. Portfolio > Holdings.** Stocks have no automatic price here, because the page can't read the widget. You can type one, or open the price card.

```text
+-------------------------------------------------------------------+  +------------------------------+
| *Holdings*   Calculators                          [+ Add holding] |  | *Holdings*  Calculators      |
+-------------------------------------------------------------------+  +------------------------------+
| PRICED NOW  8,39,365 INR, 3 of 5 holdings         Gain +21.6%     |  | PRICED NOW    8,39,365 INR   |
+-------------------------------------------------------------------+  | 3 of 5 holdings     +21.6%   |
| Holding        Qty       Paid        Now    Gain   Priced by      |  +------------------------------+
| Flexi Cap    2,000   1,50,000   1,92,800  +28.5%   NAV 21 Dec     |  | Flexi Cap  1,92,800 +28.5%   |
| Gold 22K      50 g   3,90,000   4,90,500  +25.8%   gold 15:31     |  | 2,000 units, NAV 21 Dec      |
| Cash OMR       650   1,50,000   1,56,065   +4.0%   FX 22 Dec      |  | Gold 22K   4,90,500 +25.8%   |
| RELIANCE       100   1,10,000          -       -   price card   > |  | 50 g, 15:31                  |
| INFY            50     80,000          -       -   price card   > |  | Cash OMR   1,56,065  +4.0%   |
+-------------------------------------------------------------------+  | RELIANCE   100, price card > |
| Kept only in this browser. Full ledger and tax: Market_B.         |  | INFY        50, price card > |
+-------------------------------------------------------------------+  +------------------------------+
                                                                       | [+ Add holding]              |
                                                                       | Kept only in this browser    |
                                                                       +------------------------------+
```

**A18. Portfolio > Calculators.** The five existing calculators plus a cash plan. SIP also has step-up and goal modes.

```text
+-------------------------------------------------------------------+  +------------------------------+
| Holdings   *Calculators*                                          |  | Holdings  *Calculators*      |
+-------------------------------------------------------------------+  | [SIP v]                      |
| *SIP* Step-up  Goal  Lump sum  Withdrawal  XIRR  Loan or invest   |  +------------------------------+
+---------------------------------+---------------------------------+  | Every month          5,000   |
| Every month    5,000  --o------ | YOU WOULD HAVE                  |  | --o-----------               |
| Years             10  ----o---- | 11,50,193                       |  | Years                   10   |
| Return a year    12%  -----o--- | Paid in     6,00,000            |  | ----o---------               |
| Pay at (o) month end ( ) start  | Growth      5,50,193            |  | Return a year          12%   |
+---------------------------------+---------------------------------+  | ------o-------               |
| Estimates from the figures you enter. Not advice.                 |  +------------------------------+
+-------------------------------------------------------------------+  | YOU WOULD HAVE   11,50,193   |
                                                                       | Paid in           6,00,000   |
                                                                       | Growth            5,50,193   |
                                                                       +------------------------------+
```

**A19. Status.** Opens from the bottom line. [Clear cached prices] never touches your lists or holdings.

```text
+-------------------------------------------------------------------+  +------------------------------+
| STATUS                                                    [Close] |  | STATUS               [Close] |
+-------------------------------------------------------------------+  +------------------------------+
| Source         Used for               Last answer   State         |  | Plenitude    15:30  OK       |
| Plenitude      NIFTY, sectors, IPO    15:30         OK            |  | TradingView  15:31  loaded   |
| TradingView    SENSEX, world          15:31         loaded        |  | MFapi        15:31  OK       |
| MFapi          fund NAV               15:31         OK            |  | gold-api     15:02  retrying |
| gold-api       gold, silver           15:02         retry 15:34   |  | ...                          |
| ...                                                               |  +------------------------------+
+-------------------------------------------------------------------+  | (o) Provider widgets         |
| (o) Provider widgets                        [Clear cached prices] |  | [Clear cached prices]        |
| Old records: Settings > Market records                            |  +------------------------------+
+-------------------------------------------------------------------+
```

## Market_B tabs

| Tab | Sub-tabs | Mainly for |
|---|---|---|
| Desk | your own layouts | Both |
| Day trade | Live, Options, Scanners, Futures | Day trader |
| Invest | Stock, Screener, Compare, Index value | Long term |
| Funds | All funds, Fund, Compare, SIP plan | Long term |
| Currency+ | Board, Converter, Economy | Both |
| Portfolio | Holdings, Trades, Returns, Tax, Plan | Both |
| News | Feed, IPO, Results, Company events, FII / DII | Both |
| Alerts | Rules, History, Channels | Both |
| Data | Sources, Jobs, Gaps, Export, Shared, Backup, Settings | Both |

## Market_B screens (desktop only)

The same key applies, and all figures are samples. The app's own menu is not drawn.

**B1. Desk, the page you arrange yourself**

```text
+-----------------------------------------------------------------------------------------------------+
| MARKET_B  [/ Find a symbol, fund, pair or command       ]  LIVE 14:32:07   Alerts 2     [Customize] |
| *Desk*  Day trade  Invest  Funds  Currency+  Portfolio  News  Alerts  Data    Layout [Morning v]    |
+--------------------------------+------------------------------------+-------------------------------+
| MY LIST (A)   LTP   Chg   Vol  | CHART (A) RELIANCE [1m] [5m] [D]   | BREADTH, all NSE stocks       |
| RELIANCE  1,200.0 -1.0%  1.2x  |       |  |                         | 600 up ###---- 1,500 down     |
| INFY      1,700.0 +1.5%  2.1x  |   |  ||||||  |     -- VWAP         | New highs 12, lows 61         |
| HDFCBANK  1,000.0 +0.3%  0.8x  |  |||||    ||||||   ~~ EMA 20       |-------------------------------|
| GOLD MCX 1,07,000 -0.8%  1.0x  |  ||           |||||                | FII -2,100, DII +2,400 Cr     |
| USD/INR     92.50 +0.1%     -  |  ..|.||.|||.||..|  volume          | NIFTY put-call ratio 0.82     |
+--------------------------------+------------------------------------+-------------------------------+
| UNUSUAL NOW                    | MY PORTFOLIO                       | COMING UP                     |
| DEF  +9.9%  5.2x usual volume  | Value 24,50,000   Today -8,200     | 3 IPOs close today            |
| XYZ  -9.9%  8.0x usual volume  | Gain +4,12,000    XIRR 14.1%       | Holiday Fri 25 Dec            |
+--------------------------------+------------------------------------+-------------------------------+
```

**B2. Day trade > Live**

```text
+-----------------------------------------------------------------------------------------------------+
| Day trade:  *Live*  Options  Scanners  Futures           List [Intraday 1 v]   Linked group (A)     |
+--------------------------------+------------------------------------+-------------------------------+
| LIST          LTP   Chg   Vol  | RELIANCE 1,200.00  -1.0%   [1m v]  | ORDER BOOK                    |
| RELIANCE  1,200.0 -1.0%  1.2x  |        |                           |  Qty    Buy | Sell   Qty      |
| INFY      1,700.0 +1.5%  2.1x  |   |  |||||  |      -- VWAP         |  420 1199.9 | 1200.0 210      |
| HDFCBANK  1,000.0 +0.3%  0.8x  |  |||||   ||||||    == day range    |  900 1199.8 | 1200.1 640      |
| SBIN        800.0 -0.6%  1.4x  |  ||          ||||  .. prev close   |  310 1199.7 | 1200.2 120      |
| [+ Add] [Columns] [Colours]    | [Indicators] [Draw] [Compare]      | Total 1.2L  | 0.9L            |
+--------------------------------+------------------------------------+-------------------------------+
| DAY FIGURES                    | LEVELS                             | NEWS ON THIS STOCK            |
| Open 1,210    High 1,215       | Opening range 1,205 - 1,215        | 14:10 Headline text...        |
| Low 1,190     VWAP 1,202       | Pivot 1,204  R1 1,214  S1 1,193    | 11:32 Headline text...        |
| Volume 78L, 1.2x usual         | Usual daily range 22               | 09:41 Headline text...        |
+--------------------------------+------------------------------------+-------------------------------+
```

**B3. Day trade > Options**

```text
+-----------------------------------------------------------------------------------------------------+
| Day trade:  Live  *Options*  Scanners  Futures     [NIFTY v]  [29 Dec v]  Spot 24,000  VIX 13.0     |
| Put-call ratio 0.82    Max pain 24,000    Most puts 23,800    Most calls 24,500    14:32:05         |
+-----------------------------------------------------------------------------------------------------+
| CALLS  OI   OI chg     IV   Delta      LTP |   STRIKE   |    LTP   Delta     IV   OI chg  OI PUTS   |
|     1.2Cr     +12%   11.8    0.62    210.5 |   23,900   |   98.4   -0.38   12.4      +8%   0.9Cr    |
|     2.1Cr     +31%   11.5    0.51    152.0 |  *24,000*  |  139.0   -0.49   12.1     +22%   1.8Cr    |
|     2.8Cr     +44%   11.3    0.40    104.2 |   24,100   |  190.5   -0.60   12.0      -5%   0.7Cr    |
+------------------------------------------------+----------------------------------------------------+
| OPEN INTEREST BY STRIKE    # calls   = puts    | PUT-CALL RATIO TODAY                               |
| 23,800  ##          ===========                |  1.0 \__                                           |
| 24,000  #######     =======                    |  0.8    \___/\___                                  |
| 24,500  ##########  ==                         |      09:15          14:32                          |
| [Strikes 10 v]  [Columns]  [Earlier today v]   | [Compare with yesterday]  [Export CSV]             |
+------------------------------------------------+----------------------------------------------------+
```

**B4. Day trade > Scanners**

```text
+-----------------------------------------------------------------------------------------------------+
| Day trade:  Live  Options  *Scanners*  Futures                     [+ New scan]   Every [1 min v]   |
+------------------------------+----------------------------------------------------------------------+
| MY SCANS                hits | Volume > 2 x 20-day average  AND  Price > VWAP  AND  Change > 1%     |
| (o) Volume burst          18 | [+ Condition]  [+ Group]  In [All NSE stocks v]  [Save] [Alert me]   |
| ( ) Opening range up       7 |----------------------------------------------------------------------|
| ( ) Gap up, holding        5 | Symbol     LTP    Chg  Volume  From VWAP  RSI  Sector      Since     |
| ( ) Near day high         24 | DEF      120.4  +9.9%    5.2x      +3.1%   78  Power       10:42     |
| ( ) 52-week high          12 | GHI      480.0  +8.1%    3.7x      +2.2%   74  Chemicals   11:05     |
| ( ) Oversold bounce       11 | JKL    1,960.0  +3.2%    2.4x      +0.9%   66  Autos       13:20     |
| [Copy a ready-made scan]     | [Columns]  [Colours]  [Send to a list]  [Export CSV]                 |
+------------------------------+----------------------------------------------------------------------+
```

**B5. Day trade > Futures**

```text
+-----------------------------------------------------------------------------------------------------+
| Day trade:  Live  Options  Scanners  *Futures*             [Index and stock v]  [29 Dec v]  [MCX v] |
+-----------------------------------------------------------------------------------------------------+
|  Contract             LTP      Chg   Open interest   OI chg   Over spot   Reading                   |
|  NIFTY 29 Dec    24,050.0    -0.4%          1.20Cr     +3.1%         +50   New selling              |
|  BANKNIFTY       60,150.0    -0.3%           15.0L     -1.2%        +150   Buyers leaving           |
|  RELIANCE         1,203.0    -1.0%            2.0L     +5.0%          +3   New selling              |
|  CRUDEOIL Jan     7,500.0    +1.0%           8,000     +2.0%           -   New buying               |
+-----------------------------------------------------------------------------------------------------+
| Reading combines price and open interest. New buying: both up. New selling: price down, OI up.      |
+-----------------------------------------------------------------------------------------------------+
```

**B6. Invest > Stock**

```text
+-----------------------------------------------------------------------------------------------------+
| Invest:  *Stock*  Screener  Compare  Index value        RELIANCE  Reliance Industries      [+ List] |
+------------------------------------------------+----------------------------------------------------+
| PRICE SINCE 2000, adjusted  [1Y][5Y][10Y][Max] | VALUE          Now   Sector    Own 5-year range    |
|                               __/\/\_          | P/E           22.0     18.0    low [---o--] high   |
|                 __/\__/\_/\/\/                 | P/B            2.0      1.7    low [--o---] high   |
|     ____/\_/\__/           200-day ~~~         | ROCE         10.0%    16.0%    low [-o----] high   |
+------------------------------------------------+----------------------------------------------------+
| RESULTS, Rs crore   FY24    FY25    FY26    Q2 | OWNERS         Now    A year ago                   |
| Sales                ...     ...     ...   ... | Promoters    50.0%       50.0%                     |
| Profit               ...     ...     ...   ... | Foreign      19.0%       21.0%                     |
| Free cash flow       ...     ...     ...   ... | Indian funds 20.0%       18.0%                     |
+------------------------------------------------+----------------------------------------------------+
| COMPANY EVENTS                                 | MY CASE                                            |
| 14 Aug  Dividend 5.50                          | Why I own it, and what would change my mind        |
| 28 Oct  Bonus 1 for 1                          | Buy below 1,150     Review on 15 Jan     [Edit]    |
+------------------------------------------------+----------------------------------------------------+
```

**B7. Invest > Screener**

```text
+-----------------------------------------------------------------------------------------------------+
| Invest:  Stock  *Screener*  Compare  Index value                [Quality at a fair price v] [+ New] |
| ROCE > 18  AND  Debt / equity < 0.5  AND  3-year profit growth > 12%  AND  P/E < own 5-year median  |
| In [NIFTY 500 v]    42 of 500 match        [Save]  [Alert when one enters]  [Columns]  [Export CSV] |
+-----------------------------------------------------------------------------------------------------+
|  Symbol       Price     1Y   3Y a yr    P/E   Median   ROCE   Debt/eq   Profit 3Y   My score        |
|  AAA          850.0   +18%      +22%   24.1     29.0    31%      0.10        +19%         86        |
|  BBB        2,310.0    -4%      +14%   18.6     23.5    26%      0.00        +15%         81        |
|  CCC          415.0    +9%      +11%   14.2     15.1    21%      0.32        +13%         74        |
+-----------------------------------------------------------------------------------------------------+
| My score is your own formula, for example 40% ROCE + 30% growth + 30% cheapness      [Edit formula] |
+-----------------------------------------------------------------------------------------------------+
```

**B8. Invest > Index value**

```text
+-----------------------------------------------------------------------------------------------------+
| Invest:  Stock  Screener  Compare  *Index value*                                                    |
+------------------------------------------------+----------------------------------------------------+
| INDEX       P/E   Cheaper than     P/B   Yield | NIFTY 50 P/E, 5 years                              |
| NIFTY 50   21.0   62% of days      3.2    1.3% |  26 |    /\                                        |
| Bank       13.5   71% of days      2.0    1.0% |  22 |_/\/  \__/\_    now 21.0                      |
| Midcap     30.0   35% of days      4.5    0.8% |  18 |            \_/                               |
+------------------------------------------------+----------------------------------------------------+
```

**B9. Funds**

```text
+-----------------------------------------------------------------------------------------------------+
| Funds:  *All funds*  Fund  Compare  SIP plan                         NAV 21 Dec, all live schemes   |
| [Equity v] [Flexi cap v] [Direct v] [Growth v]  [+ Rule]     38 funds       [Columns]  [Export CSV] |
+-----------------------------------------------------------------------------------------------------+
|  Fund               NAV     1Y  3Y a yr  5Y a yr   Rolling 3Y   Worst fall    Rank   My SIP         |
|  Flexi Cap A       96.4  +2.1%   +11.7%   +13.0%       +14.2%         -18%    3/38   yes            |
|  Flexi Cap B       41.2  +5.6%   +15.3%   +16.1%       +15.0%         -24%    1/38   no             |
|  Flexi Cap C      180.2  -1.2%    +9.8%   +11.9%       +10.7%         -29%   29/38   no             |
+-----------------------------------------------------------------------------------------------------+
```

**B10. Currency+**

```text
+-----------------------------------------------------------------------------------------------------+
| Currency+:  *Board*  Converter  Economy                                             Updated 14:32   |
+--------------------------------+--------------------------------+-----------------------------------+
| CURRENCY         Rate  30 days | MCX FUTURES     LTP     Chg    | WORLD           LTP     Chg       |
| USD/INR         92.50   ~~~~~~ | Gold Feb   1,07,000   -0.8%    | GIFT NIFTY  24,050.0  -0.4%       |
| OMR/INR        240.10   ~~~~~~ | Silver Mar 1,22,500   -1.4%    | S&P 500      7,300.0  -0.3%       |
| EUR/INR         98.90   ~~~~~~ | Crude Jan     7,500   +1.0%    | Nikkei      61,000.0  +1.6%       |
| AED/INR         25.20   ~~~~~~ | Copper Dec    1,090   -0.2%    | Brent           90.0  +0.9%       |
+--------------------------------+--------------------------------+-----------------------------------+
| CRYPTO                         | ECONOMY                        | ALERT IDEAS                       |
| Bitcoin   42,00,000     +0.1%  | RBI rate   6.00%   18 Dec      | OMR/INR above 241                 |
| Ethereum   2,70,000     -0.4%  | US rate    4.00%   18 Dec      | Gold falls 2% in a day            |
+--------------------------------+--------------------------------+-----------------------------------+
```

**B11. Portfolio**

```text
+-----------------------------------------------------------------------------------------------------+
| Portfolio:  *Holdings*  Trades  Returns  Tax  Plan         [All accounts v]  [Import]  [Export CSV] |
| Value 24,50,000    Paid 20,38,000    Gain +4,12,000 (+20.2%)    XIRR 14.1%    Today -8,200          |
+-----------------------------------------------------------------------------------------------------+
|  Holding         Qty       Paid      Price      Value    Today     Gain   Weight    XIRR            |
|  RELIANCE        100    1,100.0    1,200.0   1,20,000    -1.0%    +9.1%     4.9%    8.2%            |
|  Flexi Cap A   2,000       75.0       96.4   1,92,800    -0.1%   +28.5%     7.9%   13.0%            |
|  Gold 22K       50 g      7,800      9,810   4,90,500    -0.8%   +25.8%    20.0%   16.4%            |
+--------------------------------+--------------------------------+-----------------------------------+
| MIX                            | RISK                           | TO DO                             |
| Stocks 45%    Funds 30%        | Biggest holding 20%            | Gold 5 points over target         |
| Gold 20%      Cash 5%          | Worst fall in a year -12%      | 2 lots turn long-term in Jan      |
| [Edit targets]                 | Moves 0.9x NIFTY               | Tax-year gain so far 38,000       |
+--------------------------------+--------------------------------+-----------------------------------+
```

**B12. News**

```text
+-----------------------------------------------------------------------------------------------------+
| News:  *Feed*  IPO  Results  Company events  FII / DII             [My stocks v]  [Search         ] |
+------------------------------------------------+----------------------------------------------------+
| 14:10 INFY   Headline text...             Mint | FII / DII, Rs crore      FII cash     DII cash     |
| 13:42 NIFTY  Headline text...           Upstox | 21 Dec                     -2,100       +2,400     |
| 12:05 RBI    Press release title           RBI | 18 Dec                     -1,050         +900     |
+------------------------------------------------+----------------------------------------------------+
| IPO OPEN     Closes     Price    Lot     Bids  | EVENTS IN MY LIST                                  |
| Company A    today    100-110    100    12.0x  | 29 Dec  Ex-dividend 5.50     AAA                   |
| Company B    23 Dec   200-210     50     0.9x  | 05 Jan  Results              BBB                   |
+------------------------------------------------+----------------------------------------------------+
```

**B13. Alerts**

```text
+-----------------------------------------------------------------------------------------------------+
| Alerts:  *Rules*  History  Channels                                                   [+ New alert] |
+-----------------------------------------------------------------------------------------------------+
|  On    Rule                                            Watches       Repeat          Last fired     |
|  (o)   RELIANCE falls through 1,180                    price         once            -              |
|  (o)   NIFTY put-call ratio below 0.7                  options       once a day      18 Dec         |
|  (o)   New hit in "Volume burst" from my list          scan          every time      14:21          |
|  (o)   OMR/INR above 241                               currency      once a day      02 Dec         |
|  ( )   Any of my funds falls more than 2% in a day     fund NAV      once a day      -              |
+-----------------------------------------------------------------------------------------------------+
```

**B14. Data**

```text
+-----------------------------------------------------------------------------------------------------+
| Data:  *Sources*  Jobs  Gaps  Export  Backup  Settings                                              |
+-----------------------------------------------------------------------------------------------------+
|  Source          Used for                          Last answer    Calls today    Limit    State     |
|  Upstox stream   live prices, order book           14:32:07       2,000 symbols    40%    OK        |
|  Upstox data     candles, options, companies       14:32:05               3,400    12%    OK        |
|  NSE feed        index value, breadth              14:30:10                  96      -    OK        |
|  MFapi           fund NAV                          05:15                     14      -    OK        |
+------------------------------------------------+----------------------------------------------------+
| NEXT JOBS                                      | FILES                                              |
| 18:45 FII/DII, breadth, index value            | Every table: [CSV] [JSON]    Daily at [18:50 v]    |
| 21:15 Fund NAV                                 | Backup nightly, keeps 14.  [Back up now]           |
| Gap: INFY 1-min, 2 days   [Fill now]           | [Restore...]   [Import old Market file]            |
+------------------------------------------------+----------------------------------------------------+
```

**B15. Customize**

```text
+-----------------------------------------------------------------------------------------------------+
| CUSTOMIZE  Layout "Morning"                         [Undo]  [Reset]  [Save as...]  [Export]  [Done] |
+--------------------------+------------------------------------------+-------------------------------+
| ADD A PANEL              | Drag to move. Pull a corner to resize.   | THIS PANEL: My list           |
| Price list    Chart      | +-----------+----------------+--------+  | Title  [My list       ]       |
| Order book    Options    | | My list   | Chart          | Breadth|  | List   [Intraday 1  v]        |
| Scan results  Breadth    | | (A)       | (A)            |        |  | Group  (A) (B) (C)            |
| Sector map    News       | +-----------+--------+-------+--------+  | Update [live v]               |
| Fund table    Portfolio  | | Unusual now        | My portfolio   |  | [Columns] [Colour rules]      |
| Currency      Notes      | +--------------------+----------------+  | [Second monitor] [Remove]     |
+--------------------------+------------------------------------------+-------------------------------+
| Layouts:  Morning   Trading   Expiry day   Weekend review   Long-term                       [+ New] |
+-----------------------------------------------------------------------------------------------------+
```

**B16. Sub-tabs not drawn.** They use the same tables, charts and buttons as the screens above.

| Sub-tab | Shows | You can |
|---|---|---|
| Invest > Compare | Up to 10 stocks, indices or funds: price from one starting point, value, growth, returns | Add, remove, change period, export |
| Funds > Fund | NAV since launch, rolling returns, worst falls, rank in category, against a NIFTY 50 fund | Add to portfolio, compare, write a note |
| Funds > Compare | Up to 6 funds side by side, and how closely they move together | Change period, export |
| Funds > SIP plan | Goals, monthly amount, yearly step-up, on track or short by how much | Add a goal, change the amount |
| Currency+ > Converter | Any pair on any date since 1999. Your bank's transfer rate against the day's rate | Enter a transfer, see its cost |
| Currency+ > Economy | Policy rates, inflation, GDP, official releases, event calendar | Set an alert on a release |
| Portfolio > Trades | Full ledger by account, charges included | Add, edit, import broker CSV, undo |
| Portfolio > Returns | XIRR and yearly return by holding, account and year, against an index | Choose index and period |
| Portfolio > Tax | Short and long-term gains by financial year, lots about to turn long-term, losses you can use | Try a sale before making it, export |
| Portfolio > Plan | Target mix, how far off you are, what to buy or sell | Edit targets |
| News > IPO | Open, upcoming and listed issues: price band, lot, bids, listing result | Set an alert on the closing day |
| News > Results | Result dates, then figures against last year | Filter to my stocks |
| News > Company events | Dividends, splits, bonuses, rights | Filter to my stocks |
| News > FII / DII | Daily flows since April 2026 | Chart, export |
| Alerts > History | Every alert, the price then, and what happened next | Clear, export |
| Alerts > Channels | Pop-up and sound on this PC. Email or phone only if you ask for it later | Test |
| Data > Jobs, Gaps | Last and next run of each job, missing days or minutes by symbol | Run now, fill now |
| Data > Export, Backup | Tables to CSV or JSON, nightly copies, old Market file | Export, schedule, restore, import |
| Data > Shared | Lists, scans and layouts from the shared file, each with what is inside | Add a copy, choose your own and copy the text for the file |
| Data > Settings | Token status, source order, refresh speed, how long to keep data, theme, spacing, keys | Change any of them |

## When something fails

Both pages follow the same four rules.

1. **The next source takes over by itself**, and the page names it.
2. **The first source is asked again** on its own, and the page goes back to it.
3. **A figure never goes blank because a source stopped.** The last one stays, with its time.
4. **Nothing goes through Claude or a connector.** Each page asks its sources directly.

### If Claude or a connector stops

| What happens | Quick Market info (Market_S) | Market(Desktop) (Market_B) |
|---|---|---|
| A connector such as NSE's is down, switched off or removed in Claude | No change | No change. It asks NSE's service directly |
| The Claude plan becomes Free, or ends | No change | No change |
| NSE's service itself is down | No change. It never used it | Upstox, then price bars for what you follow |

Work on the code by Claude is all that stops. The GitHub jobs that publish the page and refresh its news files don't use Claude either.

### If a source stops: Market_S

| What stops | You see instead |
|---|---|
| Plenitude: NIFTY and other NSE indices | BSE indices from TradingView, and the last close of each NSE index, read from a fund that holds the same shares. India VIX and NIFTY IT have no such fund here |
| Plenitude: movers, sectors, price card, energy | TradingView's top gainers, a heatmap, a BSE chart, crude prices |
| Plenitude: IPOs, results | Links to the official NSE and BSE pages |
| TradingView: SENSEX | The last close, read from a SENSEX index fund, and a link to BSE |
| TradingView: world prices | Plenitude's commodities, and a link to Google Finance |
| TradingView: world news, economic events | Links to our own Headlines and official releases |
| AlphaTradeAI heatmap | TradingView's heatmap of the SENSEX shares |
| Trendlyne scores | A link to the NSE page |
| Frankfurter rates | ExchangeRate-API, then Currency API |
| Gold API | Currency API |
| MFapi NAVs | captnemo for funds read before |
| Binance | Coinbase |
| Feedr news | rss2json, then the app's own business headlines |
| Policy rates, inflation, GDP | The last figure, with its date |
| Every provider's box: ad blocker, private DNS, office network | One line above the figures. Rates, gold, funds and headlines go on, and index funds stand in for NIFTY and SENSEX |
| The internet connection | One line with the time of the figures. Every tab still opens, because its files were fetched ahead, and the app can be opened again. All of it renews once the phone is back online |

### If a source stops: Market_B

| What stops | It uses instead |
|---|---|
| Upstox prices, or no token | After the second miss: NSE's own service, a few minutes late, for every share, small firm, trust and gold bond |
| NSE's service too | Price bars that need no token, for what you follow, the main indices and the industries |
| All three | The last prices, with their time |
| Upstox daily history | NSE's history of two years, with splits and bonuses taken out. The full history follows once Upstox is back |
| Upstox options, order book, accounts, FII and DII | What this PC holds, with its date. No free source replaces them |
| MFapi NAVs | AMFI's own NAV file |
| NSE index P/E | What this PC holds, with its date |
| NSE's closing figures | The day in brief is worked out on this PC, so only turnover and the value of all companies are missing |
| Currency, metals, coins, news | The same second and third sources as Market_S |
| The program or the PC | The page stays open, or opens from its own copy, and says how to start the program. It goes on by itself. Missed days and minutes are filled in later |
| The PC's internet connection | The last figures, with their time. The page and all its tabs come from the PC itself |

### Failure screens: Market_S

**F1. One provider is missing.** The line under the tabs shows only on pages that hold a box of that provider.

```text
+-------------------------------------------------------------------+  +------------------------------+
| *India*   Sectors   World                                         |  | *India*  Sectors  World      |
+-------------------------------------------------------------------+  +------------------------------+
| ! Plenitude does not answer. Each box says what        [Try again]|  | ! Plenitude does not answer. |
|   it shows instead.                                               |  |   Each box says what it      |
+---------------------------------+---------------------------------+  |   shows instead. [Try again] |
| W: BSE INDICES                  | W: SENSEX CHART                 |  +------------------------------+
|    SENSEX       80,000.00 -0.4% |  80,000.00  -0.4%               |  | W: BSE INDICES               |
|    BSE 500      35,000.00 -0.6% |      /\   /\/\                  |  |  SENSEX   80,000.00  -0.4%   |
| CLOSE OF 21 DEC, INDEX FUNDS    |  /\_/  \_/    \_                |  |  BSE 500  35,000.00  -0.6%   |
|  NIFTY 50   1 year +8%  -0.41%  |---------------------------------|  | CLOSE OF 21 DEC, INDEX FUNDS |
|  NIFTY Bank 1 year +6%  -0.30%  | SESSION                         |  |  NIFTY 50   1y +8%   -0.41%  |
|  Next 50    1 year +5%  -0.72%  | Pre-open 09:00, open 09:15      |  |  NIFTY Bank 1y +6%   -0.30%  |
| Not live. None for NIFTY IT     | Close 15:30                     |  |  ...5 more                   |
| From TradingView, because       | Next holiday Fri 25 Dec         |  | Not live. None for NIFTY IT  |
|  Plenitude did not answer       |                                 |  | From TradingView, because    |
| [Reload] [Other source] [NSE]   | [Reload] [BSE page]             |  |  Plenitude did not answer    |
+---------------------------------+---------------------------------+  +------------------------------+
```

**F2. No box can open.** The usual causes are an ad blocker, a private DNS setting or an office network. [Show the box anyway] is for the rare case where only the check is blocked. A box that gave up shrinks to a few lines and tries again every 5 minutes.

```text
+-------------------------------------------------------------------+  +------------------------------+
| ! Plenitude and TradingView do not answer. An ad       [Try again]|  | ! Plenitude and TradingView  |
|   blocker, a private DNS or this network can stop them.           |  |   do not answer. An ad       |
|   Rates, gold, funds and headlines do not need them.              |  |   blocker... [Try again]     |
+---------------------------------+---------------------------------+  +------------------------------+
| NSE INDICES                     | SENSEX                          |  | NSE INDICES                  |
| Plenitude and TradingView did   | TradingView did not answer.     |  | Plenitude and TradingView    |
| not answer. Tries again every   | Tries again every 5 minutes.    |  | did not answer.              |
| 5 minutes. [Show it anyway]     | [Show it anyway]                |  | [Show it anyway]             |
| CLOSE OF 21 DEC, INDEX FUNDS    | CLOSE OF 21 DEC, INDEX FUNDS    |  | CLOSE OF 21 DEC, INDEX FUNDS |
|  NIFTY 50   1 year +8%  -0.41%  |  SENSEX     1 year +7%  -0.38%  |  |  NIFTY 50   1y +8%   -0.41%  |
|  NIFTY Bank 1 year +6%  -0.30%  |                                 |  |  NIFTY Bank 1y +6%   -0.30%  |
| [Reload] [NSE page]             | [Reload] [BSE page]             |  | [Reload] [NSE page]          |
+---------------------------------+---------------------------------+  +------------------------------+
```

**F3. Offline.** Everything our page read before stays. Boxes that were open stay open. Every tab opens. In the rare case that a tab's file isn't on the phone yet, it says "Funds opens by itself once you are online again." Older browsers remember that a file failed. There the page loads itself again, at most once a minute and only while that tab is on screen. The bottom line reads "Offline, so no source is asked."

```text
+-------------------------------------------------------------------+  +------------------------------+
| ! You are offline. The figures here are from 15:31 or before.     |  | ! You are offline. The       |
|   They renew by themselves once you are back.                     |  |   figures here are from      |
+-------------------------------------------------------------------+  |   15:31 or before.           |
| USD/INR 92.50 +0.1%  OMR/INR 240.10 +0.1%  Gold 10,700/g -0.8%    |  +------------------------------+
+---------------------------------+---------------------------------+  | USD/INR   OMR/INR   Gold /g  |
| INDICES                         | BREADTH AND MOVERS              |  | 92.50     240.10    10,700   |
| Opens once you are online again | Opens once you are online again |  +------------------------------+
| CLOSE OF 21 DEC, INDEX FUNDS    | [NSE page]                      |  | INDICES                      |
|  NIFTY 50   1 year +8%  -0.41%  |                                 |  | Opens once you are online    |
+---------------------------------+---------------------------------+  +------------------------------+
```

**F4. Status.** The column "If it stops" is there all the time. On a phone it shows under a source that has stopped.

```text
+-------------------------------------------------------------------+  +------------------------------+
| STATUS                                                    [Close] |  | STATUS               [Close] |
+-------------------------------------------------------------------+  +------------------------------+
| Source      Used for        Last   State          If it stops     |  | Plenitude   -  did not       |
| Plenitude   NIFTY, movers   -      did not answer TradingView,    |  |    answer. Instead:          |
|                                                   and index funds |  |    TradingView, and index    |
| Gold API    Gold            15:31  OK             Currency API    |  |    funds for NIFTY           |
| MFapi       Fund NAV        15:31  OK             captnemo        |  | Gold API    15:31  OK        |
| BIS         Policy rates    18 Dec OK             The last figure |  | MFapi       15:31  OK        |
|                                                   stays           |  | ...                          |
+-------------------------------------------------------------------+  +------------------------------+
```

### Failure screens: Market_B

**F5. The top line** says which prices you are looking at. It changes by itself, in both directions.

```text
| MARKET(DESKTOP)  (o) LIVE 14:32:07                                                Upstox stream     |
| MARKET(DESKTOP)  ( ) NSE open until 15:30 IST. Prices are a few minutes late      no token          |
| MARKET(DESKTOP)  (!) Your Upstox token stopped working. Data > Settings. Prices from NSE, ...       |
| MARKET(DESKTOP)  (!) NSE does not answer. New prices only for what you follow     price bars        |
| MARKET(DESKTOP)  (!) No price source answers. Prices of 14:20 stay                last prices       |
| MARKET(DESKTOP)  (x) Market(Desktop) stopped. Trying again. To start it: ...      program is off    |
```

**F6. Data > Sources.** The first table says who is in use now, who is next, and why the one before is not used.

```text
+-----------------------------------------------------------------------------------------------------+
| Data:  *Sources*  Jobs  Gaps  Export  Shared  Backup  Settings                                      |
+-----------------------------------------------------------------------------------------------------+
| IF SOMETHING STOPS                                                                                  |
|  Data                 In use now            If that stops                  Why not the one before   |
|  Prices               NSE's own service     price bars, then what          Upstox needs a token     |
|                                             this PC holds                                           |
|  Daily price history  Upstox, no token      NSE's own service, 2 years                              |
|  Options, accounts    What this PC holds    Nothing after this one         Upstox needs a token     |
|  Fund NAVs            AMFI                  What this PC holds             MFapi answered 503       |
|  Currency             Frankfurter           two more, then this PC                                  |
| Nothing goes through Claude or its connectors.                                         [Export v]   |
+-----------------------------------------------------------------------------------------------------+
| ALL SOURCES   last answer, calls today and state of each                                            |
+-----------------------------------------------------------------------------------------------------+
```

**F7. The day in brief,** a panel for any layout. It is worked out on this PC. At about 15:55 IST it is kept for good, and it can go to the phone, without anything you own in it.

```text
+--------------------------------------------------+
| THE DAY IN BRIEF                 [22 Dec v]      |
| NIFTY 50      24,000.00   -0.4%                  |
| SENSEX        80,000.00   -0.4%                  |
| Bank NIFTY    60,000.00   -0.3%                  |
| Shares up 600, down 1,500   Highs 12, lows 61    |
| Best IT +0.8%    Weakest Metals -1.9%            |
| Rises   DEF +9.9%   GHI +8.1%   JKL +7.7%        |
| Falls   XYZ -9.9%   UVW -8.4%   RST -8.0%        |
| Foreign funds -2,100    Indian funds +2,400 Cr   |
| Yours   -0.3% today                              |
+--------------------------------------------------+
```
