/** Mutual fund NAV, returns and search. The maths is the app's existing, tested fund maths. */
import { calculateTrailingReturns, sanitizeAndSortNavHistory } from '../../market/features/funds/fundMath.js';
import { daysBefore, getJson, isIsoDate, positive, utcDate } from './http.js';

const API = 'https://api.mfapi.in/mf/';
export const INDEX_FUND = Object.freeze({ code: '120716', name: 'UTI Nifty 50 Index Fund' });
/** A fund that holds the same shares as each index. India VIX and NIFTY IT have none in this list. */
export const FOLLOWERS = Object.freeze({
  'nifty-50': INDEX_FUND.code, 'nifty-bank': '147620', 'nifty-next-50': '143341', 'nifty-midcap-150': '147622', 'nifty-smallcap-250': '147623',
  'nifty-500': '147625', 'nifty-financial-services': '152577', sensex: '119065',
});
const SUMMARY_DAYS = 3 * 366 + 12;

export const isFundCode = value => /^\d{3,8}$/.test(String(value ?? ''));
export const fundUrl = (code, now, days) => `${API}${code}?startDate=${days ? daysBefore(now, days) : '1990-01-01'}&endDate=${utcDate(now + 330 * 60_000)}`;

export function parseMfapi(payload, code) {
  const meta = payload?.meta;
  if (String(meta?.scheme_code) !== String(code)) throw new Error('sent a different fund');
  const history = sanitizeAndSortNavHistory(payload.data);
  if (!history.length) throw new Error('sent no NAV');
  return {
    code: String(code), name: String(meta.scheme_name ?? '').trim(), house: String(meta.fund_house ?? '').trim(),
    category: String(meta.scheme_category ?? '').replace(/^.*?\s-\s/, '').trim(), isin: meta.isin_growth || null, history,
  };
}

export function parseCaptnemo(payload, held) {
  if (!held?.isin || payload?.ISIN !== held.isin || !positive(payload.nav) || !isIsoDate(payload.date)) throw new Error('sent an unexpected reply');
  const rows = [...(payload.historical_nav ?? []).map(([date, nav]) => ({ date, nav })), { date: payload.date, nav: payload.nav }];
  return { code: held.code, name: held.name, house: held.house, category: held.category, isin: held.isin, history: sanitizeAndSortNavHistory(rows) };
}

const returnOf = (returns, key) => (returns[key]?.available ? returns[key].returnPercent / 100 : null);

/** The few numbers a list row needs. Small enough to keep for the next visit. */
export function summarizeFund(fund) {
  const { history, ...about } = fund;
  const last = history.at(-1), before = history.at(-2);
  const returns = calculateTrailingReturns(history);
  return {
    ...about, nav: last.nav, date: last.date,
    day: before ? last.nav / before.nav - 1 : null,
    month: returnOf(returns, '1M'), year: returnOf(returns, '1Y'), year3: returnOf(returns, '3Y'),
    trend: history.slice(-22).map(point => point.nav),
  };
}

export const fundAsOf = value => Date.parse((value.date ?? value.history.at(-1).date) + 'T00:00:00Z');

export function checkFund(value, { held }) {
  const nav = value.nav ?? value.history.at(-1).nav;
  const last = held?.nav ?? held?.history?.at(-1)?.nav;
  if (!positive(nav)) throw new Error('sent an impossible NAV');
  // A split or a wrong scheme would show here. Funds do not halve in a few days.
  const days = held ? (fundAsOf(value) - fundAsOf(held)) / 86_400_000 : 0;
  if (last && days < 30 && Math.abs(nav / last - 1) > 0.35) throw new Error('jumped more than a fund can');
}

export const fundSources = (code, { summary, days = SUMMARY_DAYS }) => {
  const shape = summary ? summarizeFund : fund => fund;
  return [
    { id: 'mfapi', label: 'MFapi', load: async ({ signal, now }) => shape(parseMfapi(await getJson('mfapi', fundUrl(code, now, days), signal), code)) },
    {
      id: 'captnemo-nav', label: 'captnemo', load: async ({ signal, held }) => {
        if (!held?.isin) throw new Error('needs an earlier answer from MFapi');
        return shape(parseCaptnemo(await getJson('captnemo-nav', 'https://mf.captnemo.in/nav/' + held.isin, signal), held));
      },
    },
  ];
};

export function parseFundSearch(rows) {
  if (!Array.isArray(rows)) throw new Error('sent an unexpected reply');
  return rows.filter(row => isFundCode(row?.schemeCode) && row.schemeName)
    .map(row => ({ code: String(row.schemeCode), name: String(row.schemeName).replace(/\s+/g, ' ').trim() })).slice(0, 400);
}
export const searchFunds = async (query, signal) =>
  parseFundSearch(await getJson('mfapi', API + 'search?q=' + encodeURIComponent(query.trim()), signal, 1024 * 1024));

/**
 * MFapi's own search stops at 15 rows and mixes in closed schemes. Its full
 * list (0.8 MB sent, 38,000 schemes) has the NAV date, house and category, so
 * the page loads it once when a reader starts typing, and keeps it in memory.
 */
export function parseDirectory(rows) {
  if (!Array.isArray(rows) || rows.length < 1000) throw new Error('sent an unexpected reply');
  const isoDay = text => { const [day, month, year] = String(text).split('-'); return `${year}-${month}-${day}`; };
  const dated = rows.filter(row => isFundCode(row?.schemeCode) && row.schemeName && /^\d{2}-\d{2}-\d{4}$/.test(row.date ?? ''));
  const newest = dated.reduce((last, row) => { const day = isoDay(row.date); return day > last ? day : last; }, '');
  const oldest = daysBefore(Date.parse(newest), 21);
  return dated.filter(row => isoDay(row.date) >= oldest).map(row => ({
    code: String(row.schemeCode), name: String(row.schemeName).replace(/\s+/g, ' ').trim(),
    house: String(row.fundHouse ?? '').replace(/\s+Mutual Fund$/i, '').trim() || 'Other',
  }));
}
let directory = null;
export function loadDirectory() {
  directory ??= getJson('mfapi', API + 'latest', AbortSignal.timeout(20_000), 24 * 1024 * 1024).then(parseDirectory)
    .catch(error => { directory = null; throw error; });
  return directory;
}
const simple = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Every word must start a word of the scheme or house name. Direct growth plans and earlier matches come first. */
export function findFunds(list, query) {
  const wanted = simple(query).split(' ').filter(Boolean);
  if (!wanted.length) return [];
  const score = row => (/\bgrowth\b/i.test(row.name) ? 0 : 2) + (isDirect(row.name) ? 0 : 1);
  return list.filter(row => {
    const text = ' ' + simple(row.house + ' ' + row.name);
    return wanted.every(word => text.includes(' ' + word));
  }).sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name));
}

export const isDirect = name => /\bdirect\b/i.test(name);
/** Shorter names for narrow rows: "Flexi Cap Fund, direct, growth". */
export function shortFundName(name) {
  return String(name ?? '').replace(/\s*[-–]\s*/g, ', ').replace(/\b(Direct|Regular)\s+Plan\b/gi, (_, kind) => kind.toLowerCase())
    .replace(/\bGrowth(\s+(Option|Plan))?\b/gi, 'growth')
    .replace(/\b(SMALL|MID|LARGE|FLEXI|MULTI|CAP|FUND|EQUITY|INDEX|VALUE)\b/g, word => word[0] + word.slice(1).toLowerCase()).replace(/\(\s*/g, '(').replace(/\s+/g, ' ').replace(/(, )+/g, ', ').trim();
}
