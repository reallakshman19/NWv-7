import { PUBLIC_STORE } from '../../config/publicStore.js';

/**
 * Registry describes permitted UI workflows, NOT legal authorization for
 * acquiring/re-publishing native NSE/BSE prices.
 * A provider becoming reachable must never change these policies.
 */
export const MARKET_SOURCE_ACTIONS = Object.freeze(['LINK','EMBED','BROWSER_FETCH','LOCAL_DISPLAY','LOCAL_CALCULATE','PUBLIC_SNAPSHOT']);
export const NSE_DASHBOARD_SOURCE_ID = 'nse-mcp-dashboard';
export const NSE_DASHBOARD_SOURCE_URL = 'https://www.nseindia.in/nse-mcp';
export const ECB_FX_SOURCE_ID = 'ecb-fx-reference';
export const ALL_RATES_TODAY_FX_SOURCE_ID = 'all-rates-today-ecb';
export const ALL_RATES_TODAY_FX_CREDIT_URL = 'https://allratestoday.com/';
export const CURRENCY_API_PAGES_SOURCE_ID = 'currency-api-pages';
export const CURRENCY_API_JSDELIVR_SOURCE_ID = 'currency-api-jsdelivr';
export const GOLD_API_SOURCE_ID = 'gold-api';
export const GOLDPRICE_DEV_SOURCE_ID = 'goldprice-dev';
export const TRADINGVIEW_FX_SOURCE_ID = 'tradingview-fx';
export const TRADINGVIEW_FX_INR_BASES = Object.freeze(['OMR', 'USD', 'EUR', 'GBP']);
export const TRADINGVIEW_COMMODITIES_SOURCE_ID = 'tradingview-commodities';
export const ECB_INR_REFERENCE_BASES = Object.freeze(['USD', 'EUR', 'GBP']);
export const PLENITUDE_BASE_URL = 'https://www.plenitude.co.in';
export const PLENITUDE_NSE_EMBED_URL = 'https://www.plenitude.co.in/embed/indices?list=nifty-50%2Cnifty-bank';
export const PLENITUDE_INDEX_SLUGS = Object.freeze([
  'nifty-50', 'bse-sensex', 'nifty-bank', 'nifty-midcap-150', 'nifty-smallcap-250',
  'nifty-next-50', 'nifty-500', 'nifty-it', 'nifty-financial-services', 'india-vix'
]);
export const PLENITUDE_COMMODITY_SLUGS = Object.freeze(['gold', 'silver', 'crude-oil', 'natural-gas', 'copper']);
export const PLENITUDE_WIDGET_PATHS = Object.freeze([
  '/embed/market', '/embed/indices', '/embed/sectors', '/embed/commodities',
  '/embed/ipo', '/embed/results', '/embed/stock', '/embed/fund'
]);
export const CBO_OMR_PEG_SOURCE_URL = 'https://cbo.gov.om/Pages/FixedPeg.aspx';
const entry = (id, publisher, accessMode, rights, actions, url, notes) =>
  Object.freeze({id,publisher,accessMode,rights,actions:Object.freeze(actions),url,notes});
export const MARKET_SOURCES = Object.freeze({
  'tradingview-bse':entry('tradingview-bse','TradingView','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.tradingview.com/widget/','Opt-in BSE display; no extraction'),
  [TRADINGVIEW_FX_SOURCE_ID]:entry(TRADINGVIEW_FX_SOURCE_ID,'TradingView','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.tradingview.com/markets/currencies/','Existing attributed INR currency board; no extraction or native rates'),
  'tradingview-global-indices':entry('tradingview-global-indices','TradingView','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.tradingview.com/widget/','Opt-in global indices display; no extraction'),
  [TRADINGVIEW_COMMODITIES_SOURCE_ID]:entry(TRADINGVIEW_COMMODITIES_SOURCE_ID,'TradingView','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.tradingview.com/widget/','Opt-in commodities & bullion display; no extraction'),
  'alpha-nifty-heatmap':entry('alpha-nifty-heatmap','AlphaTradeAI','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://alphatradeai.in/widgets','Attributed NIFTY 50, Bank NIFTY and sector heatmaps only. No extraction or calculation.'),
  'plenitude-nse-indices':entry('plenitude-nse-indices','Plenitude Connect','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.plenitude.co.in/pages/tools/embed-widgets','Provider-hosted market, index, sector, stock, fund, commodity, IPO, and results widgets; no extraction'),
  [GOLDPRICE_DEV_SOURCE_ID]:entry(GOLDPRICE_DEV_SOURCE_ID,'GoldPrice.dev','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://goldprice.dev/widgets/gold-price','Provider-hosted XAU/USD spot gold widget fallback; no extraction'),
  'nse-indices':entry('nse-indices','NSE','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.nseindia.com/market-data/live-market-indices','No native price redistribution'),
  'nse-equities':entry('nse-equities','NSE','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.nseindia.com/market-data/live-equity-market','No native price redistribution'),
  [NSE_DASHBOARD_SOURCE_ID]:entry(NSE_DASHBOARD_SOURCE_ID,'NSE','DIRECT_ON_DEMAND','NO_PUBLICATION',
    ['LINK','LOCAL_DISPLAY'],NSE_DASHBOARD_SOURCE_URL,'On-demand official MCP data for the local dashboard; no archive, CSV or public snapshot'),
  'nse-ipo':entry('nse-ipo','NSE','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.nseindia.com/market-data/all-upcoming-issues-ipo','No fake verified-empty status'),
  'bse-ipo':entry('bse-ipo','BSE','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx','No fake verified-empty status'),
  'amfi-nfo':entry('amfi-nfo','AMFI','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.amfiindia.com/','Do not republish AMFI bulk NAV/NFO data'),
  'mfapi':entry('mfapi','MFapi','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://www.mfapi.in/docs/','Personal browser directory metadata and scheme-specific request; original NAV date; no public snapshot'),
  'frankfurter':entry('frankfurter','Frankfurter','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://frankfurter.dev/','Automatic USD/INR, EUR/INR and GBP/INR require the ECB dataset; OMR/INR supports fallback deliveries'),
  [ECB_FX_SOURCE_ID]:entry(ECB_FX_SOURCE_ID,'European Central Bank','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://data.ecb.europa.eu/methodology/exchange-rates','Attributed daily ECB INR reference and same-date USD or GBP crosses'),
  [ALL_RATES_TODAY_FX_SOURCE_ID]:entry(ALL_RATES_TODAY_FX_SOURCE_ID,'AllRatesToday','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH'],ALL_RATES_TODAY_FX_CREDIT_URL,'Browser display of the latest ECB reference requires a visible AllRatesToday link'),
  [CURRENCY_API_PAGES_SOURCE_ID]:entry(CURRENCY_API_PAGES_SOURCE_ID,'Currency API (Pages)','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://latest.currency-api.pages.dev/','Open-source daily currency rates JSON via Cloudflare Pages'),
  [CURRENCY_API_JSDELIVR_SOURCE_ID]:entry(CURRENCY_API_JSDELIVR_SOURCE_ID,'Currency API (jsDelivr)','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/omr.json','Open-source daily currency rates JSON fallback via jsDelivr CDN'),
  [GOLD_API_SOURCE_ID]:entry(GOLD_API_SOURCE_ID,'Gold API','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://gold-api.com/assets/gold','Indicative live gold, silver, platinum and copper prices in USD'),
  'cbo-omr-peg':entry('cbo-omr-peg','Central Bank of Oman','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],CBO_OMR_PEG_SOURCE_URL,'Published USD peg used in a separately labeled app estimate'),
  'world-bank':entry('world-bank','World Bank','LICENSED_OPEN_DATA','NO_PUBLICATION',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://data.worldbank.org/','Indicator-specific license review pending'),
  'pib-economy-news':entry('pib-economy-news','Press Information Bureau','LICENSED_OPEN_DATA','OPEN_LICENSE_CONFIRMED',
    ['LINK','BROWSER_FETCH'],'https://www.pib.gov.in/AllRelease.aspx?lang=1&reg=20','Attributed releases are validated by the economy feed contract'),
  // Market_S sources. Upstox is listed so that a public page can prove it never uses it.
  'er-api':entry('er-api','ExchangeRate-API','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://www.exchangerate-api.com','Free daily rates; needs a visible credit link; no republishing'),
  'binance-data':entry('binance-data','Binance public data','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://www.binance.com/en/markets','Market-data-only address; crypto prices in USDT'),
  'coinbase':entry('coinbase','Coinbase','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://www.coinbase.com/converter','Second source for crypto prices'),
  'bis':entry('bis','Bank for International Settlements','LICENSED_OPEN_DATA','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://data.bis.org/topics/CBPOL','Central bank policy rates with their own dates'),
  'captnemo-nav':entry('captnemo-nav','captnemo','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://mf.captnemo.in/','Second source for fund NAV by ISIN; personal browser display only'),
  'news-pulse':entry('news-pulse','Pulse by Zerodha','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH'],'https://pulse.zerodha.com/','Headline, time and link only, read through Feedr or rss2json; opens the publisher page'),
  'news-mint':entry('news-mint','Mint','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH'],'https://www.livemint.com/rss','Feed for personal, non-commercial reading; headline, time and link only'),
  'news-line':entry('news-line','BusinessLine','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH'],'https://www.thehindubusinessline.com/rssfeeds/','Feed for personal, non-commercial reading; headline, time and link only'),
  'news-rbi':entry('news-rbi','Reserve Bank of India','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH'],'https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx','Press release titles, reproduced with the RBI named as source'),
  'shared-lists':entry('shared-lists','Shared lists','LICENSED_OPEN_DATA','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH'],'https://github.com/' + PUBLIC_STORE,'Names of stocks and funds the owner shares in a public text file; no prices'),
  'trendlyne-widgets':entry('trendlyne-widgets','Trendlyne','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://trendlyne.com/web-widget/showcase','Free widgets Trendlyne offers for other sites; shown whole, never read'),
  'tradingview-market-info':entry('tradingview-market-info','TradingView','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.tradingview.com/widget/','News, screener and economic calendar widgets; shown whole, never read'),
  'upstox':entry('upstox','Upstox','DIRECT_ON_DEMAND','NO_PUBLICATION',
    ['LINK'],'https://upstox.com/developer/api-documentation/','Private use on the owner\'s own PC in Market_B only; never on a public page'),
  'newsnweather-market-news':entry('newsnweather-market-news','NewsnWeather editorial','USER_LOCAL','LOCAL_ONLY',
    ['LOCAL_CALCULATE'],null,'Reuse qualified existing news only'),
  'personal-local':entry('personal-local','User device','USER_LOCAL','LOCAL_ONLY',
    ['LOCAL_CALCULATE'],null,'Never upload local holdings or transaction details')
});
export function getMarketSource(id) {
  return Object.hasOwn(MARKET_SOURCES,id) ? MARKET_SOURCES[id] : null;
}
export function mayPerformSourceAction(id, action) {
  if (!MARKET_SOURCE_ACTIONS.includes(action)) return false;
  const source=getMarketSource(id);
  // Public native price snapshots are closed until a separate owner/license decision.
  return Boolean(source && action!=='PUBLIC_SNAPSHOT' && source.actions.includes(action));
}

/** Exact allowed source hostnames, not arbitrary subdomains or proxy fallbacks. */
export const MARKET_SOURCE_HOSTS = Object.freeze({
  'tradingview-bse':Object.freeze(['www.tradingview.com','s3.tradingview.com','s.tradingview.com']),
  [TRADINGVIEW_FX_SOURCE_ID]:Object.freeze(['www.tradingview.com','s3.tradingview.com','s.tradingview.com']),
  'tradingview-global-indices':Object.freeze(['www.tradingview.com','s3.tradingview.com','s.tradingview.com']),
  [TRADINGVIEW_COMMODITIES_SOURCE_ID]:Object.freeze(['www.tradingview.com','s3.tradingview.com','s.tradingview.com']),
  'alpha-nifty-heatmap':Object.freeze(['alphatradeai.in']),
  'plenitude-nse-indices':Object.freeze(['www.plenitude.co.in']),
  [GOLDPRICE_DEV_SOURCE_ID]:Object.freeze(['goldprice.dev','www.goldprice.dev']),
  'nse-indices':Object.freeze(['www.nseindia.com']),
  'nse-equities':Object.freeze(['www.nseindia.com']),
  [NSE_DASHBOARD_SOURCE_ID]:Object.freeze(['www.nseindia.in','mcp.nseindia.in']),
  'nse-ipo':Object.freeze(['www.nseindia.com']),
  'bse-ipo':Object.freeze(['www.bseindia.com']),
  'amfi-nfo':Object.freeze(['www.amfiindia.com']),
  'mfapi':Object.freeze(['www.mfapi.in','api.mfapi.in']),
  'frankfurter':Object.freeze(['frankfurter.dev','api.frankfurter.dev']),
  [ECB_FX_SOURCE_ID]:Object.freeze(['data.ecb.europa.eu','data-api.ecb.europa.eu']),
  [ALL_RATES_TODAY_FX_SOURCE_ID]:Object.freeze(['allratestoday.com']),
  [CURRENCY_API_PAGES_SOURCE_ID]:Object.freeze(['latest.currency-api.pages.dev']),
  [CURRENCY_API_JSDELIVR_SOURCE_ID]:Object.freeze(['cdn.jsdelivr.net']),
  [GOLD_API_SOURCE_ID]:Object.freeze(['api.gold-api.com','gold-api.com']),
  'cbo-omr-peg':Object.freeze(['cbo.gov.om']),
  'world-bank':Object.freeze(['data.worldbank.org','api.worldbank.org']),
  'pib-economy-news':Object.freeze(['www.pib.gov.in','pib.gov.in']),
  'er-api':Object.freeze(['www.exchangerate-api.com','open.er-api.com']),
  'binance-data':Object.freeze(['www.binance.com','data-api.binance.vision']),
  'coinbase':Object.freeze(['www.coinbase.com','api.coinbase.com']),
  'bis':Object.freeze(['data.bis.org','stats.bis.org']),
  'captnemo-nav':Object.freeze(['mf.captnemo.in']),
  'shared-lists':Object.freeze(['raw.githubusercontent.com','github.com']),
  'news-pulse':Object.freeze(['pulse.zerodha.com','www.feedrapp.info','api.rss2json.com']),
  'news-mint':Object.freeze(['www.livemint.com','www.feedrapp.info','api.rss2json.com']),
  'news-line':Object.freeze(['www.thehindubusinessline.com','www.feedrapp.info','api.rss2json.com']),
  'news-rbi':Object.freeze(['www.rbi.org.in','www.feedrapp.info','api.rss2json.com']),
  'trendlyne-widgets':Object.freeze(['trendlyne.com']),
  'tradingview-market-info':Object.freeze(['www.tradingview.com','s3.tradingview.com','s.tradingview.com']),
  'upstox':Object.freeze(['upstox.com']),
  'newsnweather-market-news':Object.freeze([]),
  'personal-local':Object.freeze([])
});
export function isAllowedMarketSourceUrl(sourceId, rawUrl) {
  if (typeof rawUrl !== 'string' || !getMarketSource(sourceId)) return false;
  try {
    const parsed=new URL(rawUrl);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      (!parsed.port || parsed.port === '443') &&
      (MARKET_SOURCE_HOSTS[sourceId] || []).includes(parsed.hostname);
  } catch {
    return false;
  }
}

export function ecbInrReferenceLegs(base) {
  if (!ECB_INR_REFERENCE_BASES.includes(base)) throw new Error('Unsupported ECB INR reference');
  return base === 'EUR' ? ['INR'] : [base, 'INR'];
}

export function ecbInrReferenceUrl(base) {
  return 'https://data-api.ecb.europa.eu/service/data/EXR/D.' + ecbInrReferenceLegs(base).join('+') + '.EUR.SP00.A';
}

export function allRatesTodayInrUrl(base) {
  return ALL_RATES_TODAY_FX_CREDIT_URL + 'api/compat/frankfurter/latest?from=EUR&to=' + ecbInrReferenceLegs(base).join(',');
}

/** Bind the admitted source URL to the exact INR reference pair. */
export function matchesEcbInrReferenceUrl(sourceId, rawUrl, instrumentId) {
  if (!isAllowedMarketSourceUrl(sourceId, rawUrl)) return false;
  const pair = /^FX:(USD|EUR|GBP)\/INR$/.exec(instrumentId ?? '');
  if (!pair) return false;
  const [, base] = pair;
  if (sourceId === ALL_RATES_TODAY_FX_SOURCE_ID) return rawUrl === allRatesTodayInrUrl(base);
  const url = new URL(rawUrl);
  return sourceId === ECB_FX_SOURCE_ID && !url.hash && url.origin + url.pathname === ecbInrReferenceUrl(base);
}

export function isEcbUsdInrReferenceUrl(rawUrl) {
  return matchesEcbInrReferenceUrl(ECB_FX_SOURCE_ID, rawUrl, 'FX:USD/INR');
}

const PLENITUDE_LOOK_VALIDATORS = Object.freeze({
  theme: value => value === 'light' || value === 'dark',
  density: value => value === 'compact' || value === 'comfortable',
  corners: value => value === 'rounded' || value === 'square',
  accent: value => /^[0-9a-fA-F]{6}$/.test(value),
});

const PLENITUDE_PATH_VALIDATORS = Object.freeze({
  '/embed/market': {
    required: [],
    params: { count: v => ['1', '3', '5'].includes(v) }
  },
  '/embed/indices': {
    required: [],
    params: {
      list: v => {
        const items = v.split(',').filter(Boolean);
        return items.length >= 1 && items.length <= 8 && items.every(s => PLENITUDE_INDEX_SLUGS.includes(s));
      }
    }
  },
  '/embed/sectors': {
    required: [],
    params: { count: v => ['8', '12', '16'].includes(v) }
  },
  '/embed/commodities': {
    required: [],
    params: {
      list: v => {
        const items = v.split(',').filter(Boolean);
        return items.length >= 1 && items.length <= 5 && items.every(s => PLENITUDE_COMMODITY_SLUGS.includes(s));
      }
    }
  },
  '/embed/ipo': {
    required: [],
    params: {
      show: v => ['open', 'upcoming', 'all'].includes(v),
      count: v => ['3', '5', '8', '10'].includes(v)
    }
  },
  '/embed/results': {
    required: [],
    params: {
      days: v => ['3', '5', '7'].includes(v),
      count: v => ['3', '4', '6', '8'].includes(v)
    }
  },
  '/embed/stock': {
    required: ['symbol'],
    params: { symbol: v => /^[A-Z0-9&-]{1,20}$/.test(v) }
  },
  '/embed/fund': {
    required: ['code'],
    params: { code: v => /^\d{3,8}$/.test(v) }
  }
});

/** Validates that a Plenitude embed URL uses an approved widget path and sanitized parameters. */
export function isValidPlenitudeEmbedUrl(rawUrl) {
  if (!isAllowedMarketSourceUrl('plenitude-nse-indices', rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hash) return false;
    const spec = PLENITUDE_PATH_VALIDATORS[parsed.pathname];
    if (!spec) return false;
    for (const reqKey of spec.required) {
      if (!parsed.searchParams.has(reqKey)) return false;
    }
    for (const [key, val] of parsed.searchParams.entries()) {
      const validator = spec.params[key] || PLENITUDE_LOOK_VALIDATORS[key];
      if (!validator || !validator(val)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Builds a validated, theme-synchronized Plenitude Connect embed URL. */
export function buildPlenitudeEmbedUrl(widget, params = {}, look = {}) {
  const path = '/embed/' + String(widget || '').trim().toLowerCase();
  if (!Object.hasOwn(PLENITUDE_PATH_VALIDATORS, path)) {
    throw new Error('Unsupported Plenitude embed widget: ' + widget);
  }
  const url = new URL(PLENITUDE_BASE_URL + path);
  for (const [k, v] of Object.entries(params || {})) {
    if (v != null && v !== '') url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  for (const [k, v] of Object.entries(look || {})) {
    if (v != null && v !== '' && Object.hasOwn(PLENITUDE_LOOK_VALIDATORS, k)) {
      url.searchParams.set(k, String(v));
    }
  }
  const built = url.toString();
  if (!isValidPlenitudeEmbedUrl(built)) {
    throw new Error('Invalid Plenitude embed parameters for ' + path);
  }
  return built;
}

export function currencyApiUrl(sourceId, base, version = 'latest') {
  const cleanBase = String(base || '').trim().toLowerCase();
  if (!/^[a-z]{3}$/.test(cleanBase)) throw new Error('Unsupported currency base');
  if (sourceId === CURRENCY_API_PAGES_SOURCE_ID) {
    return `https://latest.currency-api.pages.dev/v1/currencies/${cleanBase}.json`;
  }
  if (sourceId === CURRENCY_API_JSDELIVR_SOURCE_ID) {
    const tag = version === 'latest' || /^\d{4}-\d{2}-\d{2}$/.test(version) ? version : 'latest';
    return `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/currencies/${cleanBase}.json`;
  }
  throw new Error('Unsupported Currency API sourceId: ' + sourceId);
}

export function isValidCurrencyApiUrl(sourceId, rawUrl, instrumentId) {
  if (!isAllowedMarketSourceUrl(sourceId, rawUrl)) return false;
  const pair = /^FX:([A-Z]{3})\/([A-Z]{3})$/.exec(instrumentId ?? '');
  if (!pair || pair[1] === pair[2]) return false;
  const base = pair[1].toLowerCase();
  try {
    const parsed = new URL(rawUrl);
    if (parsed.search || parsed.hash) return false;
    if (sourceId === CURRENCY_API_PAGES_SOURCE_ID) {
      return parsed.pathname === `/v1/currencies/${base}.json`;
    }
    if (sourceId === CURRENCY_API_JSDELIVR_SOURCE_ID) {
      const m = /^\/npm\/@fawazahmed0\/currency-api@(latest|\d{4}-\d{2}-\d{2})\/v1\/currencies\/([a-z]{3})\.json$/.exec(parsed.pathname);
      return Boolean(m && m[2] === base);
    }
    return false;
  } catch {
    return false;
  }
}

export function goldApiUrl(symbol = 'XAU') {
  const sym = String(symbol || '').trim().toUpperCase();
  if (sym !== 'XAU' && sym !== 'XAG') throw new Error('Unsupported Gold API metal: ' + sym);
  return `https://api.gold-api.com/price/${sym}`;
}

export function isValidGoldApiUrl(rawUrl, instrumentId) {
  if (!isAllowedMarketSourceUrl(GOLD_API_SOURCE_ID, rawUrl)) return false;
  const match = /^COMMODITY:(XAU|XAG)\/USD$/.exec(instrumentId ?? '');
  if (!match) return false;
  return rawUrl === goldApiUrl(match[1]);
}
