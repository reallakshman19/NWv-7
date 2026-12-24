/**
 * For each number: its sources in order, how often it changes, and the checks
 * it must pass. Item ids: rates, metal:XAU, crypto, policy, inflation, growth,
 * daystart, shared,
 * news:pulse, fund:122639, fundfull:122639.
 */
import { CRYPTO_SOURCES } from '../data/crypto.js';
import { bisAsOf, policySource, worldBankSource } from '../data/economy.js';
import { checkFund, fundAsOf, fundSources, isFundCode } from '../data/funds.js';
import { METALS, checkMetal, dayStartSource, metalSources, metalsAgree } from '../data/metals.js';
import { FEEDS, feedSources, officialSource, sectionsSource } from '../data/news.js';
import { RATE_SOURCES, checkRates, ratesAgree, ratesAsOf } from '../data/rates.js';
import { sharedSource } from '../data/sharedSource.js';
import { DAY_MS, nextNavUpdate } from './nseClock.js';

const MINUTE = 60_000;
const every = gap => okAt => okAt + gap;
const newest = value => value.items[0].at;
/** The day-start file appears within two hours of midnight UTC. */
const nextDayStart = (okAt, { value }) => {
  const today = Math.floor(okAt / DAY_MS) * DAY_MS;
  return Date.parse(value.date) >= today ? today + DAY_MS + 30 * MINUTE : okAt + 30 * MINUTE;
};

const fixed = {
  rates: {
    sources: [RATE_SOURCES.frankfurter, RATE_SOURCES.erApi, RATE_SOURCES.currencyApi],
    asOf: ratesAsOf, check: checkRates, agree: ratesAgree, nextDue: every(30 * MINUTE),
    confirm: { source: RATE_SOURCES.erApi, every: DAY_MS / 2, agree: ratesAgree },
  },
  daystart: { sources: [dayStartSource], asOf: value => Date.parse(value.date), nextDue: nextDayStart },
  shared: { sources: [sharedSource], asOf: value => value.at, nextDue: every(60 * MINUTE) },
  crypto: { sources: CRYPTO_SOURCES, asOf: value => value.at, nextDue: every(MINUTE) },
  policy: { sources: [policySource], asOf: bisAsOf, nextDue: every(DAY_MS) },
  inflation: { sources: [worldBankSource('inflation')], asOf: value => Date.UTC(value.year, 0, 1), nextDue: every(DAY_MS) },
  growth: { sources: [worldBankSource('growth')], asOf: value => Date.UTC(value.year, 0, 1), nextDue: every(DAY_MS) },
  'news:pulse': { sources: [...feedSources('pulse'), sectionsSource], asOf: newest, nextDue: every(5 * MINUTE) },
  'news:mint': { sources: feedSources('mint'), asOf: newest, nextDue: every(5 * MINUTE) },
  'news:line': { sources: feedSources('line'), asOf: newest, nextDue: every(5 * MINUTE) },
  'news:rbi': { sources: feedSources('rbi'), asOf: newest, nextDue: every(30 * MINUTE) },
  'news:official': { sources: [officialSource], asOf: newest, nextDue: every(60 * MINUTE) },
};
for (const symbol of Object.keys(METALS)) {
  fixed['metal:' + symbol] = {
    sources: metalSources(symbol), asOf: value => value.at, check: checkMetal, agree: metalsAgree, nextDue: every(MINUTE),
  };
}

export const NEWS_ITEMS = Object.freeze([...Object.keys(FEEDS).map(name => 'news:' + name), 'news:official']);

/** Least time between two requests to the same provider. Both refuse bursts. */
export const PROVIDER_GAPS = Object.freeze({ 'gold-api': 1_000, rss2json: 1_600 });

export function describeItem(id) {
  if (Object.hasOwn(fixed, id)) return fixed[id];
  const [kind, code] = String(id).split(':');
  if (!isFundCode(code)) return null;
  const shared = { asOf: fundAsOf, check: checkFund, nextDue: nextNavUpdate };
  if (kind === 'fund') return { ...shared, sources: fundSources(code, { summary: true }) };
  if (kind === 'fundfull') return { ...shared, sources: fundSources(code, { summary: false, days: null }), keep: false };
  return null;
}
