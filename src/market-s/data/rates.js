/**
 * Daily currency and metal rates against the US dollar, about 45 days of them.
 * One request covers every pair, its day change and its 30-day trend.
 */
import { DoubtfulValue } from '../refresh/engine.js';
import { daysBefore, getJson, isIsoDate, positive } from './http.js';

export const CURRENCIES = Object.freeze({
  INR: 'Indian rupee', OMR: 'Omani rial', USD: 'US dollar', EUR: 'Euro', GBP: 'British pound',
  AED: 'UAE dirham', SAR: 'Saudi riyal', QAR: 'Qatari riyal', KWD: 'Kuwaiti dinar', BHD: 'Bahraini dinar',
  SGD: 'Singapore dollar', JPY: 'Japanese yen', CNY: 'Chinese yuan', CHF: 'Swiss franc',
  AUD: 'Australian dollar', CAD: 'Canadian dollar',
});
const METALS = ['XAU', 'XAG', 'XPT'];
export const RATE_CODES = Object.freeze([...Object.keys(CURRENCIES).filter(code => code !== 'USD'), ...METALS]);
export const DEFAULT_PAIRS = Object.freeze(['OMR/INR', 'USD/INR', 'EUR/INR', 'GBP/INR']);
const REQUIRED = ['INR', 'OMR'];
const KEEP_DAYS = 45;
const OMR_PEG = 0.384497;

export const FRANKFURTER_RATES_URL = now => 'https://api.frankfurter.dev/v2/rates?base=USD&quotes=' +
  RATE_CODES.join(',') + '&from=' + daysBefore(now, KEEP_DAYS);
export const ER_API_URL = 'https://open.er-api.com/v6/latest/USD';
export const CURRENCY_API_USD_URL = 'https://latest.currency-api.pages.dev/v1/currencies/usd.json';

const isWeekend = date => [0, 6].includes(new Date(date + 'T00:00:00Z').getUTCDay());

function assemble(byDate) {
  const all = [...byDate.keys()].sort();
  const weekdays = all.filter(date => !isWeekend(date));
  const dates = (weekdays.length ? weekdays : all).slice(-KEEP_DAYS);
  const rates = {};
  for (const code of RATE_CODES) rates[code] = dates.map(date => byDate.get(date)[code] ?? null);
  const value = { dates, rates };
  for (const code of REQUIRED) if (!latestRate(value, 'USD', code)) throw new Error('sent no ' + code + ' rate');
  return value;
}

export function parseFrankfurter(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('sent no rates');
  const byDate = new Map();
  for (const row of rows) {
    if (row?.base !== 'USD' || !RATE_CODES.includes(row.quote) || !isIsoDate(row.date) || !positive(row.rate)) continue;
    if (!byDate.has(row.date)) byDate.set(row.date, {});
    byDate.get(row.date)[row.quote] = row.rate;
  }
  if (!byDate.size) throw new Error('sent no usable rates');
  return assemble(byDate);
}

/** Adds one day of rates to the history already held. */
function addDay(held, date, quotes) {
  const byDate = new Map();
  held?.dates?.forEach((day, index) => byDate.set(day, Object.fromEntries(
    RATE_CODES.map(code => [code, held.rates[code]?.[index]]).filter(([, rate]) => positive(rate)))));
  byDate.set(date, { ...byDate.get(date), ...quotes });
  return assemble(byDate);
}

export function parseErApi(payload, held) {
  if (payload?.result !== 'success' || payload.base_code !== 'USD') throw new Error('sent an unexpected reply');
  const date = new Date(payload.time_last_update_unix * 1000).toISOString().slice(0, 10);
  const quotes = Object.fromEntries(RATE_CODES.filter(code => positive(payload.rates?.[code])).map(code => [code, payload.rates[code]]));
  return addDay(held, date, quotes);
}

export function parseCurrencyApi(payload, held) {
  if (!isIsoDate(payload?.date) || typeof payload.usd !== 'object') throw new Error('sent an unexpected reply');
  const quotes = Object.fromEntries(RATE_CODES.map(code => [code, payload.usd[code.toLowerCase()]]).filter(([, rate]) => positive(rate)));
  return addDay(held, payload.date, quotes);
}

/** [{date, rate}] for how many `quote` one `base` buys. */
export function pairSeries(value, base, quote) {
  if (!value?.dates) return [];
  const column = code => (code === 'USD' ? null : value.rates[code] ?? []);
  const from = column(base), to = column(quote);
  return value.dates.map((date, index) => {
    const a = from ? from[index] : 1, b = to ? to[index] : 1;
    return positive(a) && positive(b) ? { date, rate: b / a } : null;
  }).filter(Boolean);
}
export const latestRate = (value, base, quote) => pairSeries(value, base, quote).at(-1)?.rate ?? null;

/** Everything a rate row shows: rate, day change, 30-day low, high and trend. */
export function pairView(value, pair) {
  const [base, quote] = String(pair).split('/');
  const series = pairSeries(value, base, quote).slice(-23);
  const last = series.at(-1), before = series.at(-2);
  if (!last) return null;
  const points = series.map(point => point.rate);
  return {
    pair, base, quote, rate: last.rate, date: last.date,
    change: before ? last.rate / before.rate - 1 : null,
    low: Math.min(...points), high: Math.max(...points), points, dates: series.map(point => point.date),
  };
}

export const ratesAsOf = value => Date.parse(value.dates.at(-1) + 'T00:00:00Z');

export function checkRates(value, { held } = {}) {
  const inr = latestRate(value, 'USD', 'INR'), omr = latestRate(value, 'USD', 'OMR');
  if (inr < 50 || inr > 200) throw new Error('sent an impossible rupee rate');
  if (Math.abs(omr / OMR_PEG - 1) > 0.015) throw new Error('sent an impossible rial rate');
  if (!held) return;
  const days = Math.max(1, (ratesAsOf(value) - ratesAsOf(held)) / 86_400_000);
  const allowed = Math.min(0.25, 0.04 + 0.01 * days);
  for (const code of ['INR', 'EUR', 'GBP']) {
    const next = latestRate(value, 'USD', code), last = latestRate(held, 'USD', code);
    if (next && last && Math.abs(next / last - 1) > allowed) {
      throw new DoubtfulValue(`${code} moved ${Math.round(Math.abs(next / last - 1) * 100)}%, not confirmed`);
    }
  }
}

/** Two sources agree when the main rates are within 2%. */
export function ratesAgree(a, b) {
  return ['INR', 'OMR', 'EUR', 'GBP'].every(code => {
    const x = latestRate(a, 'USD', code), y = latestRate(b, 'USD', code);
    return !x || !y || Math.abs(x / y - 1) <= 0.02;
  });
}

export const RATE_SOURCES = Object.freeze({
  frankfurter: { id: 'frankfurter', label: 'Frankfurter', load: async ({ signal, now }) => parseFrankfurter(await getJson('frankfurter', FRANKFURTER_RATES_URL(now), signal)) },
  erApi: { id: 'er-api', label: 'ExchangeRate-API', load: async ({ signal, held }) => parseErApi(await getJson('er-api', ER_API_URL, signal), held) },
  currencyApi: { id: 'currency-api-pages', label: 'Currency API', load: async ({ signal, held }) => parseCurrencyApi(await getJson('currency-api-pages', CURRENCY_API_USD_URL, signal), held) },
});
