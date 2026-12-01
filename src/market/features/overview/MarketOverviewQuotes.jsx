/**
 * Public quote views for fixed FX pairs, spot gold, and supported BSE
 * instruments. Each fallback view carries its own provider attribution.
 */
import React from 'react';
import { fromCanonicalKey } from '../equity/equityModel.js';
import { getWidgetSymbols } from '../providers/bseCoverage.js';
import { canAttemptHeadlineEmbed } from '../indices/headlineIndexResolution.js';
import { SpotGoldQuote } from '../macro/SpotGoldQuote.jsx';
import { createTradingViewFrameUrl, TRADINGVIEW_FRAME_SANDBOX } from '../providers/tradingViewFrame.js';

const WIDGET_SCRIPT_URL = 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js';
const FX_SYMBOLS = [
  { s: 'FX_IDC:OMRINR', d: 'OMR/INR' },
  { s: 'FX_IDC:USDINR', d: 'USD/INR' },
  { s: 'FX_IDC:EURINR', d: 'EUR/INR' },
  { s: 'FX_IDC:GBPINR', d: 'GBP/INR' },
];
const OANDA_GOLD = [{ s: 'OANDA:XAUUSD', d: 'XAU/USD' }];
const GOLDPRICE_WIDGET_URL = 'https://goldprice.dev/embed/xau?currency=USD&unit=oz&karat=24&theme=auto&locale=en';
const BSE_INDICES = getWidgetSymbols('indices').symbols
  .filter(({ name }) => canAttemptHeadlineEmbed(name))
  .map(({ name, displayName }) => ({ s: name, d: displayName }));
// Separate BSE listings verified in the Market Overview widget.
const BSE_STOCKS = [
  'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'ITC', 'BHARTIARTL',
  'KOTAKBANK', 'LT', 'HINDUNILVR', 'AXISBANK', 'BAJFINANCE', 'MARUTI', 'WIPRO', 'SUNPHARMA',
].map(symbol => ({ s: 'BSE:' + symbol, d: symbol }));

/**
 * @param {{ title: string, symbols: { s: string, d: string }[], sourceUrl: string }} props
 * @returns {React.JSX.Element} An attributed, isolated view of the requested provider symbols.
 */
function QuoteWidget({ title, symbols, sourceUrl }) {
  const height = symbols.length * 60 + 12;
  const src = createTradingViewFrameUrl(WIDGET_SCRIPT_URL, {
    width: '100%',
    height,
    locale: 'en',
    colorTheme: 'dark',
    showChart: false,
    showTabs: false,
    showSymbolLogo: false,
    tabs: [{ title, symbols }],
  });

  return (
    <div className="md3-quote-widget">
      <iframe
        title={title + ' from TradingView'}
        src={src}
        sandbox={TRADINGVIEW_FRAME_SANDBOX}
        referrerPolicy="no-referrer"
        style={{ height }}
      />
      <a className="md3-quote-source" href={sourceUrl} target="_blank" rel="noopener noreferrer">
        {title} on TradingView ↗
      </a>
    </div>
  );
}

export function BseIndexCloses() {
  return (
    <div className="md3-quote-panel">
      <h3 className="md3-quote-heading">BSE index closing prices</h3>
      <p className="md3-compact-caption">Last close · Open TradingView for the session date.</p>
      <QuoteWidget title="BSE index closing prices" symbols={BSE_INDICES}
        sourceUrl="https://www.tradingview.com/markets/india/" />
    </div>
  );
}

export function CurrencyQuoteBoard() {
  return (
    <section className="md3-quote-panel" aria-label="Provider currency quotes">
      <p className="md3-compact-caption">Provider FX quotes · INR per unit</p>
      <QuoteWidget title="Currency quotes" symbols={FX_SYMBOLS}
        sourceUrl="https://www.tradingview.com/markets/currencies/" />
      <a className="md3-quote-source" href="https://www.tradingview.com/symbols/OMRINR/?exchange=FX_IDC"
        target="_blank" rel="noopener noreferrer">OMR/INR on TradingView ↗</a>
    </section>
  );
}

export function CurrencyAndGoldQuotes() {
  return (
    <div className="md3-quote-panel">
      <SpotGoldQuote fallback={
        <div className="md3-quote-panel">
          <QuoteWidget title="OANDA spot gold" symbols={OANDA_GOLD}
            sourceUrl="https://www.tradingview.com/symbols/XAUUSD/?exchange=OANDA" />
          <details>
            <summary>Spot gold on GoldPrice.dev</summary>
            <div className="md3-quote-widget">
              <iframe title="XAU/USD spot gold from GoldPrice.dev" src={GOLDPRICE_WIDGET_URL}
                loading="lazy" referrerPolicy="no-referrer" style={{ height: 175 }} />
              <a className="md3-quote-source" href="https://goldprice.dev/widgets/gold-price"
                target="_blank" rel="noopener noreferrer">GoldPrice.dev ↗</a>
            </div>
          </details>
          <div className="md3-link-grid" aria-label="Other spot gold sources">
            <a href="https://goldbroker.com/charts/gold-price" target="_blank" rel="noopener noreferrer">GoldBroker ↗</a>
            <a href="https://www.bullionvault.com/gold-price-chart.do" target="_blank" rel="noopener noreferrer">BullionVault ↗</a>
          </div>
        </div>
      } />
      <CurrencyQuoteBoard />
      <section className="md3-source-observation" aria-label="India Gold 999 benchmark">
        <strong>India Gold 999</strong>
        <small>IBJA daily reference · INR per 10 g</small>
        <a className="md3-quote-source" href="https://ibjarates.com/" target="_blank" rel="noopener noreferrer">
          View publication date and AM/PM prices on IBJA ↗
        </a>
      </section>
    </div>
  );
}

/** @param {{ title: string, symbols: { s: string, d: string }[], caption: string | null }} props */
function BseStockQuotePanel({ title, symbols, caption }) {
  if (symbols.length === 0) return null;

  return (
    <div className="md3-quote-panel">
      <h3 className="md3-quote-heading">{title}</h3>
      <p className="md3-compact-caption">{caption && `${caption} · `}Last close · Open TradingView for the session date.</p>
      <QuoteWidget title={title} symbols={symbols}
        sourceUrl="https://www.tradingview.com/markets/stocks-india/" />
    </div>
  );
}

/**
 * Shows BSE closes for saved NSE companies, or examples for an empty watchlist.
 * @param {{ savedKeys: string[] }} props
 */
export function BseStockCloses({ savedKeys }) {
  const savedSymbols = new Set(savedKeys.map(key => fromCanonicalKey(key) || key));
  const symbols = savedSymbols.size
    ? BSE_STOCKS.filter(({ d }) => savedSymbols.has(d))
    : BSE_STOCKS.slice(0, 3);
  const caption = savedSymbols.size ? 'BSE listings of your saved companies' : 'Selected tracked companies';
  return <BseStockQuotePanel title="BSE stock closing prices" symbols={symbols} caption={caption} />;
}

/**
 * Shows the supported BSE listings for the active sector's tracked companies.
 * A sector without supported listings has no embed.
 * @param {{ stocks: { symbol: string }[] }} props
 */
export function BseSectorStockCloses({ stocks }) {
  const trackedSymbols = new Set(stocks.map(({ symbol }) => symbol));
  const symbols = BSE_STOCKS.filter(({ d }) => trackedSymbols.has(d));
  return <BseStockQuotePanel title="BSE sector stock closing prices" symbols={symbols} caption={null} />;
}
