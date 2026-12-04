/**
 * Registry describes permitted UI workflows, NOT legal authorization for
 * acquiring/re-publishing native NSE/BSE prices.
 * A provider becoming reachable must never change these policies.
 */
export const MARKET_SOURCE_ACTIONS = Object.freeze(['LINK','EMBED','BROWSER_FETCH','LOCAL_CALCULATE','PUBLIC_SNAPSHOT']);
export const ECB_FX_SOURCE_ID = 'ecb-fx-reference';
export const ALL_RATES_TODAY_FX_SOURCE_ID = 'all-rates-today-ecb';
export const ALL_RATES_TODAY_FX_CREDIT_URL = 'https://allratestoday.com/';
export const ECB_INR_REFERENCE_BASES = Object.freeze(['USD', 'EUR', 'GBP']);
export const PLENITUDE_NSE_EMBED_URL = 'https://www.plenitude.co.in/embed/indices?list=nifty-50%2Cnifty-bank';
export const CBO_OMR_PEG_SOURCE_URL = 'https://cbo.gov.om/Pages/FixedPeg.aspx';
const entry = (id, publisher, accessMode, rights, actions, url, notes) =>
  Object.freeze({id,publisher,accessMode,rights,actions:Object.freeze(actions),url,notes});
export const MARKET_SOURCES = Object.freeze({
  'tradingview-bse':entry('tradingview-bse','TradingView','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.tradingview.com/widget/','Opt-in BSE display; no extraction'),
  'tradingview-global-indices':entry('tradingview-global-indices','TradingView','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.tradingview.com/widget/','Opt-in Nikkei 225 and Hang Seng display; no extraction'),
  'plenitude-nse-indices':entry('plenitude-nse-indices','Plenitude Connect','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['EMBED'],'https://www.plenitude.co.in/pages/tools/embed-widgets','Provider-hosted NIFTY 50 and NIFTY BANK reference display only; no extraction'),
  'nse-indices':entry('nse-indices','NSE','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.nseindia.com/market-data/live-market-indices','No native price redistribution'),
  'nse-equities':entry('nse-equities','NSE','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.nseindia.com/market-data/live-equity-market','No native price redistribution'),
  'nse-ipo':entry('nse-ipo','NSE','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.nseindia.com/market-data/all-upcoming-issues-ipo','No fake verified-empty status'),
  'bse-ipo':entry('bse-ipo','BSE','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx','No fake verified-empty status'),
  'amfi-nfo':entry('amfi-nfo','AMFI','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],'https://www.amfiindia.com/','Do not republish AMFI bulk NAV/NFO data'),
  'mfapi':entry('mfapi','MFapi','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://www.mfapi.in/docs/','Scheme-specific browser request; original NAV date'),
  'frankfurter':entry('frankfurter','Frankfurter','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://frankfurter.dev/','Automatic USD/INR, EUR/INR and GBP/INR require the ECB dataset; OMR/INR requires a user request'),
  [ECB_FX_SOURCE_ID]:entry(ECB_FX_SOURCE_ID,'European Central Bank','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://data.ecb.europa.eu/methodology/exchange-rates','Attributed daily ECB INR reference and same-date USD or GBP crosses'),
  [ALL_RATES_TODAY_FX_SOURCE_ID]:entry(ALL_RATES_TODAY_FX_SOURCE_ID,'AllRatesToday','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH'],ALL_RATES_TODAY_FX_CREDIT_URL,'Browser display of the latest ECB reference requires a visible AllRatesToday link'),
  'cbo-omr-peg':entry('cbo-omr-peg','Central Bank of Oman','OFFICIAL_LINK','LINK_ONLY',
    ['LINK'],CBO_OMR_PEG_SOURCE_URL,'Published USD peg used in a separately labeled app estimate'),
  'world-bank':entry('world-bank','World Bank','LICENSED_OPEN_DATA','NO_PUBLICATION',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://data.worldbank.org/','Indicator-specific license review pending'),
  'pib-economy-news':entry('pib-economy-news','Press Information Bureau','LICENSED_OPEN_DATA','OPEN_LICENSE_CONFIRMED',
    ['LINK','BROWSER_FETCH'],'https://www.pib.gov.in/AllRelease.aspx?lang=1&reg=20','Attributed releases are validated by the economy feed contract'),
  'nwv7-market-news':entry('nwv7-market-news','NWv7 editorial','USER_LOCAL','LOCAL_ONLY',
    ['LOCAL_CALCULATE'],'https://reallakshman19.github.io/NWv-7/','Reuse qualified existing news only'),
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
  'tradingview-bse':Object.freeze(['www.tradingview.com','s3.tradingview.com']),
  'tradingview-global-indices':Object.freeze(['www.tradingview.com','s3.tradingview.com']),
  'plenitude-nse-indices':Object.freeze(['www.plenitude.co.in']),
  'nse-indices':Object.freeze(['www.nseindia.com']),
  'nse-equities':Object.freeze(['www.nseindia.com']),
  'nse-ipo':Object.freeze(['www.nseindia.com']),
  'bse-ipo':Object.freeze(['www.bseindia.com']),
  'amfi-nfo':Object.freeze(['www.amfiindia.com']),
  'mfapi':Object.freeze(['www.mfapi.in','api.mfapi.in']),
  'frankfurter':Object.freeze(['frankfurter.dev','api.frankfurter.dev']),
  [ECB_FX_SOURCE_ID]:Object.freeze(['data.ecb.europa.eu','data-api.ecb.europa.eu']),
  [ALL_RATES_TODAY_FX_SOURCE_ID]:Object.freeze(['allratestoday.com']),
  'cbo-omr-peg':Object.freeze(['cbo.gov.om']),
  'world-bank':Object.freeze(['data.worldbank.org','api.worldbank.org']),
  'pib-economy-news':Object.freeze(['www.pib.gov.in','pib.gov.in']),
  'nwv7-market-news':Object.freeze(['reallakshman19.github.io']),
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
