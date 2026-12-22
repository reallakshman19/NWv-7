/** What the Funds tab works out from NAV history. Percentages here are fractions. */
import { buildComparisonOutcome } from '../../market/features/funds/fundComparison.js';
import { calculateMaxDrawdown, subtractCalendarPeriod } from '../../market/features/funds/fundMath.js';

export const RANGES = Object.freeze([['1M', { months: 1 }], ['6M', { months: 6 }], ['1Y', { years: 1 }], ['3Y', { years: 3 }], ['5Y', { years: 5 }], ['ALL', null]]);

/** The part of a history that a range covers, starting on or before its first day. */
export function sliceRange(history, range) {
  const period = RANGES.find(([id]) => id === range)?.[1];
  if (!period || !history.length) return history;
  const start = subtractCalendarPeriod(history.at(-1).date, period);
  let first = history.findIndex(point => point.date > start) - 1;
  if (first < -1) first = history.length - 1;
  return history.slice(Math.max(0, first));
}
export const toPoints = history => history.map(point => ({ date: point.date, value: point.nav }));

export function worstFall(history) {
  const fall = calculateMaxDrawdown(history);
  return fall.mddPercent < 0 ? { fall: fall.mddPercent / 100, from: fall.peakDate, to: fall.troughDate } : null;
}

/** Value today of the same amount paid in every month for `years` years, last payment one month ago. */
export function sipValue(history, monthly, years) {
  if (!history?.length) return null;
  const last = history.at(-1), months = years * 12;
  if (history[0].date > subtractCalendarPeriod(last.date, { years })) return null;
  let units = 0, index = 0;
  for (let back = months; back >= 1; back -= 1) {
    const day = subtractCalendarPeriod(last.date, { months: back });
    while (index < history.length - 1 && history[index].date < day) index += 1;
    units += monthly / history[index].nav;
  }
  return { paid: monthly * months, value: units * last.nav };
}

/** Compares two to four funds over the days they share. */
export function compareFunds(funds, range) {
  const cache = Object.fromEntries(funds.map(fund => [fund.code, { observations: fund.history, schemeName: fund.name }]));
  const outcome = buildComparisonOutcome(funds.map(fund => fund.code), cache, range);
  if (!outcome?.isReady) return null;
  return {
    from: outcome.alignedDates[0], to: outcome.alignedDates.at(-1),
    rows: funds.map(fund => {
      const row = outcome.metricsByScheme[fund.code];
      return {
        code: fund.code, name: fund.name,
        points: outcome.seriesByScheme[fund.code].map(point => ({ date: point.date, value: point.normalized })),
        gain: row.returnPercent === null ? null : row.returnPercent / 100, yearly: row.isCagr,
        fall: row.mddPercent / 100, swings: row.volatilityPercent === null ? null : row.volatilityPercent / 100,
      };
    }),
  };
}

const HOUSES = [
  'Aditya Birla Sun Life', 'Axis', 'Bajaj Finserv', 'Bandhan', 'Bank of India', 'Baroda BNP Paribas', 'Canara Robeco', 'DSP', 'Edelweiss',
  'Franklin India', 'Franklin', 'Groww', 'HDFC', 'Helios', 'HSBC', 'ICICI Prudential', 'Invesco India', 'ITI', 'JM', 'Jio BlackRock', 'Kotak', 'LIC MF', 'Mahindra Manulife',
  'Mirae Asset', 'Motilal Oswal', 'Navi', 'Nippon India', 'NJ', 'Parag Parikh', 'PGIM India', 'Quant', 'Quantum', 'Samco', 'SBI', 'Shriram', 'Sundaram', 'Tata',
  'Taurus', 'Trust', 'Union', 'UTI', 'WhiteOak Capital', 'Zerodha', '360 ONE', 'Old Bridge', 'Unifi', 'Capitalmind',
].sort((a, b) => b.length - a.length);
const KINDS = [
  ['Fund of funds', /\bfund of funds?\b|\bfof\b/i], ['Index fund or ETF', /\bindex\b|\betf\b|\bnifty\b|\bsensex\b|\bbse\s?\d/i], ['Flexi cap', /flexi\s?-?cap/i], ['Multi cap', /multi\s?-?cap/i],
  ['Large and mid cap', /large\s*(?:&|and)\s*mid/i], ['Large cap', /large\s?-?cap|bluechip|top 100/i], ['Mid cap', /mid\s?-?cap|midcap/i], ['Small cap', /small\s?-?cap/i],
  ['Tax saver (ELSS)', /elss|tax/i], ['Focused', /focused/i], ['Value or contra', /value|contra/i], ['Gold or silver', /gold|silver/i],
  ['Hybrid', /hybrid|balanced|equity savings|multi asset|arbitrage/i], ['Liquid or overnight', /liquid|overnight|money market/i], ['Debt', /bond|debt|duration|gilt|income|psu|credit|floater|savings/i],
];
export const houseOf = name => HOUSES.find(house => name.toLowerCase().startsWith(house.toLowerCase())) ?? 'Other';
export const kindOf = name => KINDS.find(([, words]) => words.test(name))?.[0] ?? 'Other';
