/** Metal prices in US dollars, and their value in rupees and rials. */
import { DoubtfulValue } from '../refresh/engine.js';
import { getJson, isIsoDate, positive, utcDate } from './http.js';
import { CURRENCY_API_USD_URL, latestRate, pairSeries } from './rates.js';

export const OUNCE_GRAMS = 31.1034768;
export const POUND_GRAMS = 453.59237;

/** `per` is the weight shown to the reader, in grams. `quoted` is the weight the USD price is for. */
export const METALS = Object.freeze({
  XAU: { name: 'Gold 24K', quoted: OUNCE_GRAMS, quotedUnit: 'oz', per: 1, unit: 'g', min: 500, max: 20_000 },
  XAG: { name: 'Silver', quoted: OUNCE_GRAMS, quotedUnit: 'oz', per: 1000, unit: 'kg', min: 5, max: 500 },
  XPT: { name: 'Platinum', quoted: OUNCE_GRAMS, quotedUnit: 'oz', per: 1, unit: 'g', min: 200, max: 10_000 },
  HG: { name: 'Copper', quoted: POUND_GRAMS, quotedUnit: 'lb', per: 1000, unit: 'kg', min: 1, max: 50 },
});

export function parseGoldApi(payload, symbol) {
  const at = Date.parse(payload?.updatedAt);
  if (payload?.symbol !== symbol || payload.currency !== 'USD' || !positive(payload.price) || !Number.isFinite(at)) {
    throw new Error('sent an unexpected reply');
  }
  return { symbol, usd: payload.price, at, daily: false };
}

export function parseCurrencyApiMetal(payload, symbol) {
  const rate = payload?.usd?.[symbol.toLowerCase()];
  if (!isIsoDate(payload?.date) || !positive(rate)) throw new Error('has no price for this metal');
  return { symbol, usd: 1 / rate, at: Date.parse(payload.date + 'T00:00:00Z'), daily: true };
}

export function checkMetal(value, { held, peek }) {
  const metal = METALS[value.symbol];
  if (value.usd < metal.min || value.usd > metal.max) throw new Error('sent an impossible price');
  const daily = pairSeries(peek?.('rates'), value.symbol, 'USD').at(-1)?.rate;
  if (daily && Math.abs(value.usd / daily - 1) > 0.12) throw new DoubtfulValue('is far from the daily price');
  if (held && !daily) {
    const days = Math.max(1, (value.at - held.at) / 86_400_000);
    if (Math.abs(value.usd / held.usd - 1) > Math.min(0.4, 0.1 + 0.02 * days)) throw new DoubtfulValue('jumped, not confirmed');
  }
}
export const metalsAgree = (a, b) => Math.abs(a.usd / b.usd - 1) <= 0.05;

/** Price of `grams` of the metal in a currency, or null when a rate is missing. */
export function metalIn(value, rates, currency, grams = METALS[value?.symbol]?.per, purity = 1) {
  if (!value) return null;
  const rate = currency === 'USD' ? 1 : latestRate(rates, 'USD', currency);
  return rate ? value.usd / METALS[value.symbol].quoted * grams * purity * rate : null;
}

/**
 * Prices at the start of the day (midnight UTC, 05:30 in India). The rates file
 * cannot serve here: its metal prices blend central-bank quotes and lag a day.
 */
export function parseDayStart(payload) {
  if (!isIsoDate(payload?.date)) throw new Error('sent an unexpected reply');
  const usd = {};
  for (const symbol of ['XAU', 'XAG', 'XPT']) {
    const rate = payload.usd?.[symbol.toLowerCase()];
    if (positive(rate)) usd[symbol] = 1 / rate;
  }
  if (!usd.XAU) throw new Error('sent no gold price');
  return { date: payload.date, usd };
}

/** Change since the start of the day. Copper has no day-start price. */
export function metalChange(value, dayStart) {
  const start = dayStart?.usd?.[value?.symbol];
  return start && dayStart.date === utcDate(value.at) ? value.usd / start - 1 : null;
}

/** 30-day trend in rupees, ending at the newest price. */
export function metalTrend(value, rates, currency = 'INR') {
  const series = pairSeries(rates, value?.symbol, currency).slice(-23).map(point => point.rate);
  const rate = latestRate(rates, 'USD', currency);
  return value && rate && series.length ? [...series.slice(0, -1), value.usd * rate] : series;
}

export const dayStartSource = {
  id: 'currency-api-pages', label: 'Currency API', load: async ({ signal }) => parseDayStart(await getJson('currency-api-pages', CURRENCY_API_USD_URL, signal)),
};

export const metalSources = symbol => [
  { id: 'gold-api', label: 'Gold API', load: async ({ signal }) => parseGoldApi(await getJson('gold-api', 'https://api.gold-api.com/price/' + symbol, signal, 4096), symbol) },
  ...(symbol === 'HG' ? [] : [{
    id: 'currency-api-pages', label: 'Currency API',
    load: async ({ signal }) => parseCurrencyApiMetal(await getJson('currency-api-pages', CURRENCY_API_USD_URL, signal), symbol),
  }]),
];
