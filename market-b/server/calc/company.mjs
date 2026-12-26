/** Turns what a company reports into the figures that screens and rules use. Percentages are plain numbers: 12.5 is 12.5%. */
import { dayNumber } from '../clock.mjs';
import { indexAt, monthsBefore } from './line.mjs';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value ?? '').replace(/[,%\s+]/g, '');
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}
/** 'Mar 2026' becomes 202603, which sorts. */
export const periodOf = text => { const match = /^([A-Za-z]{3})[a-z]*[\s'-]+(\d{4})$/.exec(String(text ?? '').trim()), month = match ? MONTHS.indexOf(match[1].toLowerCase()) + 1 : 0; return month ? Number(match[2]) * 100 + month : null; };
export const periodText = period => { const name = MONTHS[period % 100 - 1]; return `${name[0].toUpperCase()}${name.slice(1)} ${Math.floor(period / 100)}`; };
const yearBack = period => period - 100;

/** Any of the tables the source sends, as { line: { period: value } }. */
export function linesOf(rows, name = 'category') {
  const out = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    const line = String(row?.[name] ?? '').trim(); if (!line) continue;
    for (const item of Array.isArray(row.history) ? row.history : []) { const period = periodOf(item?.period), value = toNumber(item?.value); if (period && value !== null) (out[line] ??= {})[period] = value; }
  }
  return out;
}
/** The source sends only the newest four periods. Older ones it once sent are kept. */
export const joinLines = (held, fresh) => Object.fromEntries([...new Set([...Object.keys(held ?? {}), ...Object.keys(fresh)])].map(line => [line, { ...held?.[line], ...fresh[line] }]));
export const periodsOf = lines => [...new Set(Object.values(lines ?? {}).flatMap(values => Object.keys(values).map(Number)))].sort((a, b) => b - a);
const newest = values => { const period = Math.max(0, ...Object.keys(values ?? {}).map(Number)); return period ? [period, values[period]] : [null, null]; };
const growthOf = (now, before, years = 1) => (now > 0 && before > 0 ? ((now / before) ** (1 / years) - 1) * 100 : null);

export const SHAPES = {
  ratios: rows => { const out = {}; for (const row of Array.isArray(rows) ? rows : []) out[row.name] = { own: toNumber(row.company_value), sector: toNumber(row.sector_value) }; return out; },
  income: raw => ({ ...linesOf(raw?.income_statement), ...linesOf(raw?.full_statement, 'particular') }),
  quarters: raw => linesOf(raw?.income_statement),
  balance: raw => {
    const totals = {};
    for (const row of raw?.history ?? []) { const period = periodOf(row?.period); if (!period) continue; for (const line of ['total_asset', 'total_liability']) { const value = toNumber(row[line]); if (value !== null) (totals[line] ??= {})[period] = value; } }
    return { ...totals, ...linesOf(raw?.full_statement, 'particular') };
  },
  cash: raw => ({ ...linesOf(raw?.cash_flow), ...linesOf(raw?.full_statement, 'particular') }),
  owners: rows => linesOf(rows),
  profile: raw => ({ about: String(raw?.company_profile ?? '').trim().slice(0, 4_000), sector: String(raw?.sector ?? '').trim() || null, size: String(raw?.sector_market_cap_inr?.formatted ?? '').trim() || null }),
  peers: rows => (Array.isArray(rows) ? rows : []).map(row => row?.instrument_key).filter(key => /^NSE_EQ\|/.test(key ?? '')).slice(0, 12),
};
/** Tables that grow period by period, so an older answer adds to a newer one. */
export const GROWING = new Set(['income', 'quarters', 'balance', 'cash', 'owners']);

/** { period, sales, salesYear, salesBefore, profit, … } with moves in percent against a year ago and the quarter before. */
export function quarterView(lines) {
  const [period, before] = periodsOf(lines); if (!period) return null;
  const line = name => lines?.[name] ?? {}, yearAgo = period - 100, move = (now, then) => (Number.isFinite(now) && then > 0 ? (now / then - 1) * 100 : null), out = { period, before: before ?? null };
  for (const [name, source] of [['sales', 'revenue'], ['profit', 'net_profit']]) { const own = line(source); Object.assign(out, { [name]: own[period] ?? null, [name + 'Year']: move(own[period], own[yearAgo]), [name + 'Before']: move(own[period], own[before]), [name + 'Was']: own[yearAgo] ?? null }); }
  return out;
}
/** Profit of the last four quarters when all four are there, else of the last year. */
function profitNow({ quarters, income }) {
  const recent = Object.entries(quarters?.net_profit ?? {}).map(([period, value]) => [Number(period), value]).sort((a, b) => b[0] - a[0]).slice(0, 4);
  if (recent.length === 4 && recent[0][0] === recent[3][0] + (recent[0][0] % 100 > 9 ? 9 : 100 - 3)) return recent.reduce((sum, [, value]) => sum + value, 0);
  return newest(income?.net_profit)[1];
}
/** A year's accounts are known about two months after it ends. */
const knownFrom = period => { const month = period % 100 + 3, year = Math.floor(period / 100); return (month > 12 ? (year + 1) * 10_000 + (month - 12) * 100 : year * 10_000 + month * 100) + 1; };

/**
 * What the share was valued at, month by month. The source gives today's P/E and the yearly profits, so
 * an older P/E is today's, moved by how price and profit have changed since.
 */
export function valuedAt(rows, value, base, now) {
  const years = Object.entries(base ?? {}).map(([period, amount]) => [knownFrom(Number(period)), amount]).sort((a, b) => a[0] - b[0]), last = rows.at(-1);
  if (!(value > 0) || !(now > 0) || !years.length || !last) return [];
  const out = [];
  for (let index = Math.max(0, indexAt(rows, years[0][0])); index < rows.length; index += 1) {
    if (rows[index].day < years[0][0] || (index < rows.length - 1 && Math.floor(rows[index + 1].day / 100) === Math.floor(rows[index].day / 100))) continue;
    const amount = index === rows.length - 1 ? now : years.filter(([day]) => day <= rows[index].day).at(-1)[1];
    if (amount > 0) out.push({ day: rows[index].day, value: value * rows[index].c / last.c * now / amount });
  }
  return out;
}
export function rangeOf(points) {
  if (points.length < 12) return null;
  const values = points.map(row => row.value).sort((a, b) => a - b), middle = values.length / 2;
  return { low: values[0], high: values.at(-1), middle: values.length % 2 ? values[Math.floor(middle)] : (values[middle - 1] + values[middle]) / 2, since: points[0].day };
}
export const bookOf = balance => Object.fromEntries(Object.entries(balance?.total_asset ?? {}).filter(([period]) => balance.total_liability?.[period] !== undefined).map(([period, value]) => [period, value - balance.total_liability[period]]));

/** Dividends of the last twelve months, a share, with the split and bonus factors that came after each. */
export function dividendsOf(actions, today) {
  const since = monthsBefore(today, 12);
  return (actions ?? []).filter(row => row.amount > 0 && row.day > since && row.day <= today)
    .reduce((sum, row) => sum + row.amount * actions.filter(other => other.day > row.day && other.day <= today).reduce((factor, other) => factor * other.factor, 1), 0);
}

/** `prices` are adjusted daily closes, oldest first. `day` is the day the ratios belong to. */
export function figuresOf({ ratios = {}, income, quarters, balance, cash, owners, profile, actions } = {}, prices = [], day = null, today = null) {
  const own = name => ratios[name]?.own ?? null, sector = name => ratios[name]?.sector ?? null;
  const at = day && prices.length ? indexAt(prices, day) : -1, price = at >= 0 ? prices[at].c : null, cut = at >= 0 ? prices.slice(0, at + 1) : [];
  const [year, profit] = newest(income?.net_profit), [, sales] = newest(income?.revenue), before = (values, back) => values?.[year - 100 * back] ?? null;
  const [closed, assets] = newest(balance?.total_asset), [cashYear, earned] = newest(cash?.operating), book = bookOf(balance);
  const [quarter, foreign] = newest(owners?.fii), quartersHeld = periodsOf({ fii: owners?.fii ?? {} }), earlier = owners?.fii?.[yearBack(quarter)] ?? owners?.fii?.[quartersHeld.at(-1)];
  const pe = own('P/E'), pb = own('P/B'), earnedNow = profitNow({ quarters, income }), peRange = rangeOf(valuedAt(cut, pe, income?.net_profit, earnedNow)), pbRange = rangeOf(valuedAt(cut, pb, book, newest(book)[1]));
  const paid = today ? dividendsOf(actions, today) : 0;
  return {
    pe, pb, roe: own('ROE'), roa: own('ROA'), roce: own('ROCE'), ev: own('EV/EBITDA'), sectorPe: sector('P/E'), sectorPb: sector('P/B'), sectorRoce: sector('ROCE'), sectorRoe: sector('ROE'),
    // With these, P/E and P/B move with today's price instead of waiting for the next answer.
    eps: pe > 0 && price ? price / pe : null, book: pb > 0 && price ? price / pb : null,
    salesGrowth: growthOf(sales, before(income?.revenue, 1)), profitGrowth: growthOf(profit, before(income?.net_profit, 1)),
    sales3y: growthOf(sales, before(income?.revenue, 3), 3), profit3y: growthOf(profit, before(income?.net_profit, 3), 3),
    liabilityRatio: assets > 0 && balance.total_liability?.[closed] !== undefined ? balance.total_liability[closed] / assets * 100 : null,
    cashToProfit: earned !== null && income?.net_profit?.[cashYear] > 0 ? earned / income.net_profit[cashYear] * 100 : null,
    promoters: newest(owners?.promoters)[1], foreign, foreignChange: foreign !== null && quartersHeld.length > 1 ? foreign - earlier : null, funds: newest(owners?.mutual_funds)[1],
    sector: profile?.sector ?? null, peMiddle: peRange?.middle ?? null, peLow: peRange?.low ?? null, peHigh: peRange?.high ?? null, pbMiddle: pbRange?.middle ?? null, pbLow: pbRange?.low ?? null, pbHigh: pbRange?.high ?? null, valuedSince: peRange?.since ?? null, earned: earnedNow, dividends: paid || null,
  };
}

/** 'Interim Dividend - Rs 26 Per Share' and the like, as NSE writes them. */
export function readAction(row) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row?.exDate ?? '')) return null;
  const text = String(row.purpose ?? '').replace(/\s+/g, ' ').trim(), type = String(row.actionType ?? 'OTHER').toUpperCase();
  const amounts = type === 'DIVIDEND' || /\bdiv(idend)?\b/i.test(text) ? [...text.matchAll(/R[se]\.?\s*([\d,]+(?:\.\d+)?)/gi)].map(match => toNumber(match[1])).filter(value => value > 0) : [];
  // A trust names the whole payout first and then its parts.
  if (/^distribution/i.test(text)) amounts.length = Math.min(1, amounts.length);
  return { day: dayNumber(row.exDate), type: amounts.length && type === 'OTHER' ? 'DIVIDEND' : type, text: text || type, amount: amounts.length ? amounts.reduce((sum, value) => sum + value, 0) : null, factor: row.adjustmentFactor > 0 ? row.adjustmentFactor : 1 };
}
