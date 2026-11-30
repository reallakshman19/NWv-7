/**
 * Registry describes permitted UI workflows, NOT legal authorization for
 * acquiring/re-publishing native NSE/BSE prices.
 * A provider becoming reachable must never change these policies.
 */
export const MARKET_SOURCE_ACTIONS = Object.freeze(['LINK','EMBED','BROWSER_FETCH','LOCAL_CALCULATE','PUBLIC_SNAPSHOT']);
export const ALL_RATES_TODAY_FX_SOURCE_ID = 'all-rates-today-ecb';
export const ALL_RATES_TODAY_FX_CREDIT_URL = 'https://allratestoday.com/';
export const ECB_ARCHIVE_SOURCE_ID = 'market-ecb-archive';
const ECB_ARCHIVE_PATH = '/v1/fx/usd-inr';
const ECB_ARCHIVE_HORIZONS = [7, 30, 90];
const ALL_RATES_TODAY_PATH = '/api/compat/frankfurter/';
const ALL_RATES_TODAY_QUERY = '?from=EUR&to=USD,INR';
const entry = (id, publisher, accessMode, rights, actions, url, notes) =>
  Object.freeze({id,publisher,accessMode,rights,actions:Object.freeze(actions),url,notes});
export const MARKET_SOURCES = Object.freeze({
  'tradingview-bse':entry('tradingview-bse','TradingView','PROVIDER_EMBED','DISPLAY_PROVIDER_ONLY',
    ['LINK','EMBED'],'https://www.tradingview.com/widget/','Opt-in BSE display; no extraction'),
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
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://frankfurter.dev/','Automatic USD/INR is ECB-derived; other pairs require a user request'),
  'ecb-fx-reference':entry('ecb-fx-reference','European Central Bank','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH','LOCAL_CALCULATE'],'https://data.ecb.europa.eu/methodology/exchange-rates','Attributed USD/INR cross from matched daily ECB USD/EUR and INR/EUR reference rates'),
  [ALL_RATES_TODAY_FX_SOURCE_ID]:entry(ALL_RATES_TODAY_FX_SOURCE_ID,'AllRatesToday','DIRECT_ON_DEMAND','BROWSER_DIRECT_CONDITIONAL',
    ['LINK','BROWSER_FETCH'],ALL_RATES_TODAY_FX_CREDIT_URL,'Browser display of the ECB cross requires visible linked AllRatesToday credit'),
  [ECB_ARCHIVE_SOURCE_ID]:entry(ECB_ARCHIVE_SOURCE_ID,'NWv7 ECB reference archive','LICENSED_OPEN_DATA','OPEN_LICENSE_CONFIRMED',
    ['BROWSER_FETCH'],null,'Opt-in archive of the direct ECB USD/EUR and INR/EUR rates'),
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
  'nse-indices':Object.freeze(['www.nseindia.com']),
  'nse-equities':Object.freeze(['www.nseindia.com']),
  'nse-ipo':Object.freeze(['www.nseindia.com']),
  'bse-ipo':Object.freeze(['www.bseindia.com']),
  'amfi-nfo':Object.freeze(['www.amfiindia.com']),
  'mfapi':Object.freeze(['www.mfapi.in','api.mfapi.in']),
  'frankfurter':Object.freeze(['frankfurter.dev','api.frankfurter.dev']),
  'ecb-fx-reference':Object.freeze(['data.ecb.europa.eu','data-api.ecb.europa.eu']),
  [ALL_RATES_TODAY_FX_SOURCE_ID]:Object.freeze(['allratestoday.com']),
  'world-bank':Object.freeze(['data.worldbank.org','api.worldbank.org']),
  'pib-economy-news':Object.freeze(['www.pib.gov.in','pib.gov.in']),
  'nwv7-market-news':Object.freeze(['reallakshman19.github.io']),
  'personal-local':Object.freeze([])
});
export function isAllowedMarketSourceUrl(sourceId, rawUrl) {
  if (typeof rawUrl !== 'string' || !getMarketSource(sourceId)) return false;
  if (sourceId === ECB_ARCHIVE_SOURCE_ID) return isEcbUsdInrArchiveUrl(rawUrl);
  try {
    const parsed=new URL(rawUrl);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      (!parsed.port || parsed.port === '443') &&
      (MARKET_SOURCE_HOSTS[sourceId] || []).includes(parsed.hostname);
  } catch {
    return false;
  }
}

/** The ECB native observation is limited to the two EUR legs of USD/INR. */
export function isEcbUsdInrReferenceUrl(rawUrl) {
  if (!isAllowedMarketSourceUrl('ecb-fx-reference', rawUrl)) return false;
  const url = new URL(rawUrl);
  return url.hostname === 'data-api.ecb.europa.eu' && url.pathname === '/service/data/EXR/D.USD+INR.EUR.SP00.A';
}

export function allRatesTodayUsdInrUrl(range = 'latest') {
  return ALL_RATES_TODAY_FX_CREDIT_URL.slice(0, -1) + ALL_RATES_TODAY_PATH + range + ALL_RATES_TODAY_QUERY;
}

export function isAllRatesTodayUsdInrUrl(rawUrl) {
  if (!isAllowedMarketSourceUrl(ALL_RATES_TODAY_FX_SOURCE_ID, rawUrl)) return false;
  const url = new URL(rawUrl);
  const range = url.pathname.slice(ALL_RATES_TODAY_PATH.length);
  return url.pathname.startsWith(ALL_RATES_TODAY_PATH) && !url.hash && url.search === ALL_RATES_TODAY_QUERY &&
    (range === 'latest' || /^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(range));
}

function configuredEcbArchiveOrigin() {
  const configured = import.meta.env?.VITE_MARKET_REFERENCE_URL;
  if (typeof configured !== 'string' || !configured || configured !== configured.trim()) return null;
  try {
    const url = new URL(configured);
    if (configured !== url.origin && configured !== url.origin + '/') return null;
    if (url.protocol === 'https:') return url.origin;
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    return import.meta.env.DEV && loopback && url.protocol === 'http:' ? url.origin : null;
  } catch {
    return null;
  }
}

export function ecbUsdInrArchiveUrl(days) {
  const origin = configuredEcbArchiveOrigin();
  return origin && ECB_ARCHIVE_HORIZONS.includes(days) ? origin + ECB_ARCHIVE_PATH + '?days=' + days : null;
}

function isEcbUsdInrArchiveUrl(rawUrl) {
  return ECB_ARCHIVE_HORIZONS.some(days => rawUrl === ecbUsdInrArchiveUrl(days));
}
