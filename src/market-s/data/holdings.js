/**
 * Holdings with today's value. Stocks and funds come from the app's existing
 * ledger and its first-in, first-out accounting. Gold and foreign cash are kept
 * in a separate small list, because that ledger takes only stocks and funds.
 */
import { parsePortfolioPositionKey } from '../../market/features/portfolio/listingIdentity.js';
import { markSourceIsVerified } from '../../market/features/portfolio/localSourceMark.js';
import { replayAccountEvents } from '../../market/features/portfolio/portfolioEvents.js';
import { metalIn } from './metals.js';
import { stockName } from './nseNames.js';
import { CURRENCIES, latestRate } from './rates.js';

export const KARATS = Object.freeze({ 24: 1, 22: 22 / 24, 18: 18 / 24 });
export const MAX_ASSETS = 20;
const amount = value => Number.isFinite(value) && value > 0 && value < 1e12;

/** Keeps only entries this page can read back. */
export function cleanAssets(saved) {
  if (!Array.isArray(saved)) return [];
  const seen = new Set();
  return saved.filter(row => {
    if (!row || typeof row.id !== 'string' || seen.has(row.id) || !amount(row.quantity)) return false;
    if (row.paid !== null && !amount(row.paid)) return false;
    if (!(row.kind === 'gold' ? Object.hasOwn(KARATS, row.karat) : row.kind === 'cash' && Object.hasOwn(CURRENCIES, row.currency))) return false;
    seen.add(row.id);
    return true;
  }).slice(0, MAX_ASSETS).map(({ id, kind, quantity, paid, karat, currency }) => (kind === 'gold' ? { id, kind, quantity, paid, karat } : { id, kind, quantity, paid, currency }));
}

/** Units and cost of every stock and fund still held. A missing charge counts as zero and is flagged. */
export function ledgerRows(transactions = [], events = [], today) {
  const unknown = new Set(transactions.filter(row => row.fee == null || row.fee === '').map(row => row.instrumentKey));
  const priced = transactions.map(row => (row.fee == null || row.fee === '' ? { ...row, fee: 0 } : row));
  const corporate = events.filter(row => row.type === 'SPLIT' || row.type === 'BONUS');
  const { positions, oversells } = replayAccountEvents(priced, corporate, {}, today);
  const broken = new Set(oversells.map(row => row.key));
  return positions.filter(row => row.units > 0 || broken.has(row.key)).map(row => ({
    key: row.key, instrumentKey: row.instrumentKey, units: Math.round(row.units * 1e4) / 1e4, paid: Math.round(row.basis * 100) / 100,
    since: row.lastChange, noCharges: unknown.has(row.instrumentKey), broken: broken.has(row.key),
  }));
}

const settle = row => ({ ...row, gain: row.value !== null && row.paid ? row.value / row.paid - 1 : null });

/** One row per holding. `value` is null when the page has no price for it. */
export function valueHoldings({ ledger, marks = {}, assets, fund, gold, rates }) {
  const rows = ledger.map(row => {
    const { parsed } = parsePortfolioPositionKey(row.key) ?? {};
    const isFund = parsed?.type === 'FUND', symbol = parsed?.symbol ?? row.instrumentKey;
    const about = isFund ? fund(symbol) : null;
    const mark = marks[row.key];
    const typed = mark && markSourceIsVerified(mark) && mark.asOfDate >= row.since ? mark : null;
    let price = null, by = null, date = null;
    if (about) { price = about.nav; by = 'NAV'; date = about.date; }
    // A price from a later day than the NAV wins.
    if (typed && (!date || typed.asOfDate > date)) { price = typed.price; by = 'typed'; date = typed.asOfDate; }
    return settle({
      ...row, kind: isFund ? 'fund' : 'stock', symbol, exchange: parsed?.exchange, name: isFund ? about?.name ?? `Fund ${symbol}` : stockName(symbol) ?? symbol,
      price, by, date, value: price && !row.broken ? row.units * price : null,
    });
  });
  for (const asset of assets) {
    const isGold = asset.kind === 'gold';
    const value = isGold ? metalIn(gold, rates, 'INR', asset.quantity, KARATS[asset.karat])
      : asset.currency === 'INR' ? asset.quantity : asset.quantity * (latestRate(rates, asset.currency, 'INR') ?? NaN);
    rows.push(settle({
      ...asset, key: asset.id, units: asset.quantity, name: isGold ? `Gold ${asset.karat}K` : `Cash, ${asset.currency}`,
      value: Number.isFinite(value) ? value : null, by: isGold ? 'gold' : 'rate', at: isGold ? gold?.at : null, date: isGold ? null : rates?.dates.at(-1),
    }));
  }
  return rows.sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || (b.paid ?? 0) - (a.paid ?? 0));
}

/** Total of the holdings that have a price today, and the gain on those with a known cost. */
export function totalsOf(rows) {
  const priced = rows.filter(row => row.value !== null), costed = priced.filter(row => row.paid);
  const sum = (list, key) => list.reduce((total, row) => total + row[key], 0);
  const paid = sum(costed, 'paid');
  return { value: sum(priced, 'value'), priced: priced.length, all: rows.length, gain: paid ? sum(costed, 'value') / paid - 1 : null };
}
