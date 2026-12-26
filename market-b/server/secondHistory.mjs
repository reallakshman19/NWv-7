/**
 * Daily prices from NSE's own service, for when Upstox's open price history does not answer. It has about two years,
 * for what trades on NSE, and as traded: splits and bonus issues are taken out here, with the factors NSE publishes.
 */
import { addDays, dayNumber, dayText } from './clock.mjs';

const KEPT_DAYS = 740, MOST_CALLS = 10;

/** NSE's factor of an event counts for every day before it. */
export function takeOut(rows, actions) {
  const events = actions.filter(action => action.factor > 0 && action.factor !== 1);
  return rows.map(([day, o, h, l, c, v, oi]) => {
    const factor = events.reduce((all, event) => (day < event.day ? all * event.factor : all), 1), price = value => Math.round(value * factor * 1e4) / 1e4;
    return factor === 1 ? [day, o, h, l, c, v, oi] : [day, price(o), price(h), price(l), price(c), Math.round(v / factor), oi];
  });
}
const rowOf = item => [dayNumber(item.date), item.open || item.close, item.high || item.close, item.low || item.close, item.close, item.volume ?? 0, 0];

export function createSecondHistory({ nse, symbols, companies, clock }) {
  /** Oldest first. Empty when NSE has nothing on it. `from` is a date, or null for all there is. */
  return async function daysFromNse(key, from = null) {
    const row = symbols.get(key), index = key.startsWith('NSE_INDEX|');
    if (!row || !(index || row.segment === 'NSE_EQ')) return [];
    const oldest = addDays(clock.today(), -KEPT_DAYS), start = !from || from < oldest ? oldest : from, days = new Map();
    let end = null;
    for (let call = 0; call < MOST_CALLS; call += 1) {
      let part;
      try { part = await (index ? nse.indexHistory(key.split('|')[1], end) : nse.shareHistory(row.symbol, end)); }
      catch (error) { if (error.code === 'empty') break; throw error; }
      const items = (part.data ?? []).filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item.date ?? '') && item.close > 0);
      for (const item of items) days.set(dayNumber(item.date), rowOf(item));
      const first = items.map(item => item.date).sort()[0];
      if (!first || first <= start) break;
      end = addDays(first, -1);
    }
    const rows = [...days.values()].filter(item => dayText(item[0]) >= start).sort((a, b) => a[0] - b[0]);
    // Without NSE's list of events a split would look like a crash, so then there are no prices at all.
    return index || !rows.length ? rows : takeOut(rows, await companies.freshActions(row));
  };
}
