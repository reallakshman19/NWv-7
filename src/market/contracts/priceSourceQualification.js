import { validateInstrument } from './priceObservation.js';
import {
  ALL_RATES_TODAY_FX_SOURCE_ID, CURRENCY_API_JSDELIVR_SOURCE_ID, CURRENCY_API_PAGES_SOURCE_ID,
  ECB_FX_SOURCE_ID, ECB_INR_REFERENCE_BASES, GOLD_API_SOURCE_ID, GOLDPRICE_DEV_SOURCE_ID,
  TRADINGVIEW_COMMODITIES_SOURCE_ID, TRADINGVIEW_FX_SOURCE_ID, TRADINGVIEW_FX_INR_BASES,
  getMarketSource, mayPerformSourceAction, isAllowedMarketSourceUrl, matchesEcbInrReferenceUrl,
  isValidPlenitudeEmbedUrl, isValidCurrencyApiUrl, isValidGoldApiUrl
} from '../registry/sourceRegistry.js';

/**
 * MP03: preflight for vNext price-related requests only.
 * The registry remains authoritative; this narrower capability matrix cannot
 * grant permissions, certify external licensing or prove a provider response.
 * Link-only recovery and non-price datasets continue using existing services.
 */
const HEATMAP_SLUGS=Object.freeze({
  'INDEX:NSE:NIFTY50':'nifty-50',
  'INDEX:NSE:BANKNIFTY':'bank-nifty',
  'INDEX:NSE:SECTORS':'sectors',
});
export function niftyHeatmapUrl(instrumentId,theme){
  if(!Object.hasOwn(HEATMAP_SLUGS,instrumentId)||!['light','dark'].includes(theme))return null;
  return 'https://alphatradeai.in/embed/heatmap/'+HEATMAP_SLUGS[instrumentId]+'/'+theme;
}

const CAPABILITIES = Object.freeze([
  Object.freeze({ sourceId:'mfapi', action:'BROWSER_FETCH', type:'FUND', kind:'NAV' }),
  Object.freeze({ sourceId:'frankfurter', action:'BROWSER_FETCH', type:'FX', kind:'FX_REFERENCE' }),
  ...[ECB_FX_SOURCE_ID, ALL_RATES_TODAY_FX_SOURCE_ID].flatMap(sourceId =>
    ECB_INR_REFERENCE_BASES.map(base => Object.freeze({
      sourceId, action:'BROWSER_FETCH', type:'FX', kind:'FX_REFERENCE', instrumentId:'FX:' + base + '/INR'
    }))
  ),
  Object.freeze({ sourceId:CURRENCY_API_PAGES_SOURCE_ID, action:'BROWSER_FETCH', type:'FX', kind:'FX_REFERENCE' }),
  Object.freeze({ sourceId:CURRENCY_API_JSDELIVR_SOURCE_ID, action:'BROWSER_FETCH', type:'FX', kind:'FX_REFERENCE' }),
  Object.freeze({ sourceId:GOLD_API_SOURCE_ID, action:'BROWSER_FETCH', type:'COMMODITY', kind:'SPOT_QUOTE' }),
  ...Object.keys(HEATMAP_SLUGS).map(instrumentId=>Object.freeze({
    sourceId:'alpha-nifty-heatmap', action:'EMBED', type:'INDEX', kind:'HOSTED_VIEW', instrumentId
  })),
  Object.freeze({ sourceId:GOLDPRICE_DEV_SOURCE_ID, action:'EMBED', type:'COMMODITY', kind:'HOSTED_VIEW' }),
  Object.freeze({ sourceId:TRADINGVIEW_COMMODITIES_SOURCE_ID, action:'EMBED', type:'COMMODITY', kind:'HOSTED_VIEW' }),
  ...TRADINGVIEW_FX_INR_BASES.map(base => Object.freeze({
    sourceId:TRADINGVIEW_FX_SOURCE_ID, action:'EMBED', type:'FX', kind:'HOSTED_VIEW', instrumentId:'FX:' + base + '/INR'
  })),
  Object.freeze({ sourceId:'personal-local', action:'LOCAL_CALCULATE', type:'EQUITY', kind:'MANUAL_MARK' }),
  Object.freeze({ sourceId:'tradingview-bse', action:'EMBED', type:'INDEX', kind:'HOSTED_VIEW', exchange:'BSE' }),
  Object.freeze({ sourceId:'tradingview-bse', action:'EMBED', type:'EQUITY', kind:'HOSTED_VIEW', exchange:'BSE' }),
  ...[
    'INDEX:NSE:NIFTY50', 'INDEX:NSE:BANKNIFTY', 'INDEX:NSE:NIFTYMIDCAP150',
    'INDEX:NSE:NIFTYSMALLCAP250', 'INDEX:NSE:NIFTYNEXT50', 'INDEX:NSE:NIFTY500',
    'INDEX:NSE:NIFTYIT', 'INDEX:NSE:NIFTYFINSERVICE', 'INDEX:NSE:INDIAVIX',
    'INDEX:NSE:MARKETPULSE', 'INDEX:NSE:SECTORS', 'INDEX:BSE:SENSEX'
  ].map(instrumentId => Object.freeze({
    sourceId:'plenitude-nse-indices', action:'EMBED', type:'INDEX', kind:'HOSTED_VIEW', instrumentId
  })),
  Object.freeze({ sourceId:'plenitude-nse-indices', action:'EMBED', type:'EQUITY', kind:'HOSTED_VIEW', exchange:'NSE' }),
  Object.freeze({ sourceId:'plenitude-nse-indices', action:'EMBED', type:'FUND', kind:'HOSTED_VIEW' }),
  Object.freeze({ sourceId:'plenitude-nse-indices', action:'EMBED', type:'COMMODITY', kind:'HOSTED_VIEW' }),
  Object.freeze({ sourceId:'plenitude-nse-indices', action:'EMBED', type:'EVENT', kind:'HOSTED_VIEW' }),
  ...['INDEX:JP:NIKKEI225', 'INDEX:HK:HANGSENG'].map(instrumentId => Object.freeze({
    sourceId:'tradingview-global-indices', action:'EMBED', type:'INDEX', kind:'HOSTED_VIEW', instrumentId
  })),
]);

export const MARKET_PRICE_CAPABILITIES = CAPABILITIES;

/** Pure pre-network decision. ALLOWED_TO_ATTEMPT is not a qualified price. */
export function checkPriceSourceRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    return { allowed:false, state:'UNAVAILABLE', reasonCode:'INVALID_REQUEST' };
  }
  const { sourceId, action, instrument, kind, url } = request;
  const denied = reasonCode => ({ allowed:false, state:'SOURCE_RESTRICTED', reasonCode });
  if (!getMarketSource(sourceId)) return denied('UNKNOWN_SOURCE');
  if (!mayPerformSourceAction(sourceId, action)) return denied('ACTION_NOT_PERMITTED');
  if (!validateInstrument(instrument).ok) {
    return { allowed:false, state:'UNAVAILABLE', reasonCode:'INVALID_INSTRUMENT' };
  }
  const capability = CAPABILITIES.find(item => item.sourceId === sourceId &&
    item.action === action && item.type === instrument.type && item.kind === kind &&
    (!item.instrumentId || item.instrumentId === instrument.instrumentId) &&
    (!item.exchange || instrument.instrumentId.startsWith(instrument.type + ':' + item.exchange + ':')));
  if (!capability) return denied('CAPABILITY_NOT_APPROVED');
  if (action === 'LOCAL_CALCULATE') {
    if (url != null) return denied('LOCAL_REQUEST_HAS_NETWORK_URL');
  } else if (!isAllowedMarketSourceUrl(sourceId, url) ||
    (sourceId === 'alpha-nifty-heatmap' && !['dark','light'].some(theme=>url===niftyHeatmapUrl(instrument.instrumentId,theme))) ||
    (sourceId === 'plenitude-nse-indices' && !isValidPlenitudeEmbedUrl(url)) ||
    (sourceId === TRADINGVIEW_FX_SOURCE_ID && url !== 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js') ||
    ([CURRENCY_API_PAGES_SOURCE_ID, CURRENCY_API_JSDELIVR_SOURCE_ID].includes(sourceId) &&
      !isValidCurrencyApiUrl(sourceId, url, instrument.instrumentId)) ||
    (sourceId === GOLD_API_SOURCE_ID && !isValidGoldApiUrl(url, instrument.instrumentId)) ||
    ([ECB_FX_SOURCE_ID, ALL_RATES_TODAY_FX_SOURCE_ID].includes(sourceId) &&
      !matchesEcbInrReferenceUrl(sourceId, url, instrument.instrumentId))) {
    return denied('SOURCE_URL_NOT_PERMITTED');
  }
  return { allowed:true, state:'ALLOWED_TO_ATTEMPT', reasonCode:null };
}
