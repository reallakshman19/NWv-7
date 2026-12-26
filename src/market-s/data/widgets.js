/**
 * Addresses of the provider boxes. The page shows them whole and never reads
 * the numbers inside. Heights are measured on phones and on desktops, in px.
 *   proof: the provider tells the page when it has drawn
 *   timed: the box does not update by itself, so the page loads it again
 */
import {
  buildPlenitudeEmbedUrl, isAllowedMarketSourceUrl, mayPerformSourceAction,
} from '../../market/registry/sourceRegistry.js';
import { niftyHeatmapUrl } from '../../market/contracts/priceSourceQualification.js';

function widget(sourceId, fields) {
  if (!mayPerformSourceAction(sourceId, 'EMBED') || !isAllowedMarketSourceUrl(sourceId, fields.src)) {
    throw new Error('This box is not on the list of allowed sources');
  }
  return { sourceId, proof: false, timed: false, ...fields };
}

export const plenitude = (name, params, theme, phone, desktop = phone) => widget('plenitude-nse-indices', {
  id: 'plenitude-' + name, label: 'Plenitude', href: 'https://www.plenitude.co.in/',
  src: buildPlenitudeEmbedUrl(name, params, { theme }), proof: true, timed: true, phone, desktop,
});

export const tradingView = (name, config, theme, phone, desktop = phone) => widget('tradingview-market-info', {
  id: 'tradingview-' + name, label: 'TradingView', href: 'https://www.tradingview.com/',
  src: `https://s.tradingview.com/embed-widget/${name}/?locale=en#` + encodeURIComponent(JSON.stringify({
    colorTheme: theme, isTransparent: true, locale: 'en', width: '100%', height: '100%', ...config,
  })),
  phone, desktop,
});

export const TRENDLYNE_KINDS = Object.freeze({ qvt: 350, swot: 336, checklist: 492, technical: 525 });
export function trendlyne(kind, symbol) {
  if (!Object.hasOwn(TRENDLYNE_KINDS, kind)) throw new Error('Unknown Trendlyne box');
  return widget('trendlyne-widgets', {
    id: 'trendlyne-' + kind, label: 'Trendlyne', href: 'https://trendlyne.com/',
    src: `https://trendlyne.com/web-widget/${kind}-widget/Poppins/${encodeURIComponent(symbol)}/?posCol=00A25B&primaryCol=006AFF&negCol=EB3B00&neuCol=F7941E`,
    phone: TRENDLYNE_KINDS[kind], desktop: TRENDLYNE_KINDS[kind], light: true,
  });
}

export const heatmap = (bank, theme) => widget('alpha-nifty-heatmap', {
  id: 'alphatrade-heatmap', label: 'AlphaTradeAI', href: 'https://alphatradeai.in/',
  src: niftyHeatmapUrl(bank ? 'INDEX:NSE:BANKNIFTY' : 'INDEX:NSE:NIFTY50', theme), timed: true, phone: 340, desktop: 440,
});

/** The SENSEX shares only. TradingView has no NIFTY here: for an unknown name it silently draws US companies. */
export const sensexHeatmap = theme => tradingView('stock-heatmap', {
  dataSource: 'SENSEX', blockSize: 'market_cap_basic', blockColor: 'change', grouping: 'no_group', hasTopBar: false, isZoomEnabled: false, hasSymbolTooltip: true,
}, theme, 340, 440);

export const NSE_INDICES_URL = 'https://www.nseindia.com/market-data/live-market-indices';
export const BSE_SENSEX_URL = 'https://www.bseindia.com/sensex/code/16/';
export const NSE_MOVERS_URL = 'https://www.nseindia.com/market-data/top-gainers-losers';
export const NSE_HEATMAP_URL = 'https://www.nseindia.com/market-data/live-market-indices/heatmap';
export const WORLD_INDICES_URL = 'https://www.google.com/finance/markets/indexes';

/** BSE codes on TradingView write & and - as _. */
export const bseSymbol = symbol => 'BSE:' + String(symbol).replace(/[&-]/g, '_');

/** One 60 px row per symbol, with price and change. It fits a phone without sideways scrolling. */
export const quotesList = (title, rows, theme) => tradingView('market-overview', {
  showChart: false, showSymbolLogo: false, showFloatingTooltip: false, tabs: [{ title, symbols: rows.map(([s, d]) => ({ s, d })) }],
}, theme, 60 * rows.length + 50);

/** A lighter chart for phones: 136 KB on the first visit, where the full one needs 483 KB. */
export const smallChart = (symbol, dateRange, theme, phone) => tradingView('mini-symbol-overview', { symbol, dateRange, autosize: true }, theme, phone);

export const priceChart = (label, symbol, theme, phone, desktop, ranges = ['1d|1', '1m|30', '12m|1D', '60m|1W']) =>
  tradingView('symbol-overview', {
    symbols: [[label, symbol + '|1D']], chartOnly: false, autosize: true, showVolume: false, hideDateRanges: false,
    dateRanges: ranges, changeMode: 'price-and-percent', scalePosition: 'right', scaleMode: 'Normal',
  }, theme, phone, desktop);
