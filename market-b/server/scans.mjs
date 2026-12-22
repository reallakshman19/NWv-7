/** Rules over many shares: ready-made and own scans, screens, and own columns. */
import { compile } from './calc/formula.mjs';
import { FIELDS, readerOf } from './calc/fields.mjs';

export const READY_SCANS = Object.freeze([
  { id: 'volume-burst', name: 'Volume burst', rule: 'VOLUME_X > 2 and PRICE > VWAP and CHANGE > 1', sort: 'VOLUME_X', columns: ['PRICE', 'CHANGE', 'VOLUME_X', 'FROM_VWAP', 'RSI', 'SECTOR'] },
  { id: 'opening-range', name: 'Opening range up', rule: 'PRICE > OR_HIGH and VOLUME_PACE > 1.2 and CHANGE > 0', sort: 'VOLUME_PACE', columns: ['PRICE', 'CHANGE', 'OR_HIGH', 'VOLUME_PACE', 'FROM_VWAP', 'SECTOR'] },
  { id: 'gap-up', name: 'Gap up, holding', rule: 'GAP > 1.5 and PRICE >= OPEN and VALUE > 5', sort: 'GAP', columns: ['PRICE', 'CHANGE', 'GAP', 'VOLUME_X', 'FROM_VWAP', 'SECTOR'] },
  { id: 'near-high', name: 'Near day high', rule: 'FROM_HIGH > -0.3 and CHANGE > 1 and VALUE > 10', sort: 'CHANGE', columns: ['PRICE', 'CHANGE', 'FROM_HIGH', 'VOLUME_X', 'RSI', 'SECTOR'] },
  { id: 'year-high', name: '52-week high', rule: 'HIGH >= HIGH52 and VALUE > 5', sort: 'VALUE', columns: ['PRICE', 'CHANGE', 'HIGH52', 'VALUE', 'YEAR', 'SECTOR'] },
  { id: 'oversold', name: 'Oversold bounce', rule: 'RSI < 32 and CHANGE > 0.5 and PRICE > OPEN and VALUE > 5', sort: 'CHANGE', columns: ['PRICE', 'CHANGE', 'RSI', 'FROM_52L', 'VOLUME_X', 'SECTOR'] },
].map(scan => ({ ...scan, ready: true, universe: 'all' })));
const MAX_ROWS = 500;

export function createScans({ store, clock, live, symbols, board, history, ratios = () => null }) {
  const compiled = new Map();
  const ruleOf = text => {
    if (!compiled.has(text)) { if (compiled.size > 500) compiled.clear(); compiled.set(text, compile(text, FIELDS)); }
    return compiled.get(text);
  };
  const itemOf = (share, elapsed) => ({ i: share, q: live.get(share.key), s: history.statsOf(share.key), f: ratios(share.isin), or: board.range(share.key), elapsed });

  /** all | main | futures | top500 | list:ID */
  function sharesIn(universe = 'all') {
    if (universe.startsWith('list:')) return (store.doc('list', universe.slice(5))?.keys ?? []).map(symbols.get).filter(row => row?.segment);
    const main = symbols.shares().filter(row => ['EQ', 'BE'].includes(row.type));
    if (universe === 'futures') { const keys = symbols.withFutures(); return main.filter(row => keys.has(row.key)); }
    if (universe === 'top500') return main.map(row => { const quote = live.get(row.key); return [quote?.v ? quote.v * (quote.atp ?? quote.ltp) : 0, row]; }).sort((a, b) => b[0] - a[0]).slice(0, 500).map(([, row]) => row);
    if (universe === 'main') return main;
    if (universe === 'all') return symbols.shares();
    throw Object.assign(new Error('There is no such group of shares'), { status: 400 });
  }

  function run({ rule, universe = 'all', columns = ['PRICE', 'CHANGE'], sort, down = true, limit = MAX_ROWS }) {
    const started = performance.now();
    const test = ruleOf(rule);
    const shown = columns.map(column => ({ column, read: ruleOf(column).run }));
    const order = sort ? ruleOf(sort).run : null;
    const elapsed = board.elapsed(), shares = sharesIn(universe), rows = [];
    for (const share of shares) {
      const read = readerOf(itemOf(share, elapsed));
      if (test.run(read) !== true) continue;
      rows.push({ key: share.key, symbol: share.symbol, name: share.name, order: order ? order(read) : null, values: shown.map(item => item.read(read)) });
    }
    if (order) rows.sort((a, b) => (a.order === null) - (b.order === null) || (down ? -1 : 1) * (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
    return { looked: shares.length, found: rows.length, rows: rows.slice(0, Math.min(limit, MAX_ROWS)), at: board.info().at, source: board.info().source, ms: Math.round(performance.now() - started) };
  }
  /** The same columns for a fixed set of keys: price lists and holdings. */
  function columnsFor(keys, columns) {
    const shown = columns.map(column => ruleOf(column).run), elapsed = board.elapsed();
    return keys.map(key => {
      const share = symbols.get(key) ?? { key, symbol: key, name: key };
      const read = readerOf(itemOf(share, elapsed));
      return { key, values: shown.map(item => item(read)) };
    });
  }

  // ---- saved scans, run after every board ----
  const seen = new Map();
  const list = () => [...READY_SCANS, ...store.docs('scan')];
  function runSaved() {
    const results = [], day = clock.latestSession();
    for (const scan of list()) {
      try {
        const result = run({ ...scan, limit: MAX_ROWS });
        const before = seen.get(scan.id)?.day === day ? seen.get(scan.id) : null;
        const since = new Map(result.rows.map(row => [row.key, before?.since.get(row.key) ?? clock.now()]));
        // Shares that were already hits when the program started are not news.
        const fresh = before ? result.rows.filter(row => !before.ever.has(row.key)) : [];
        const ever = new Set([...(before?.ever ?? []), ...since.keys()]);
        seen.set(scan.id, { day, since, ever, found: result.found, error: null });
        results.push({ scan, fresh, found: result.found });
      } catch (error) { seen.set(scan.id, { day, since: new Map(), ever: new Set(), found: 0, error: error.message }); }
    }
    live.tell('scans', counts());
    return results;
  }
  const counts = () => list().map(scan => ({ id: scan.id, found: seen.get(scan.id)?.found ?? null, error: seen.get(scan.id)?.error ?? null }));
  return {
    run, columnsFor, runSaved, counts, list,
    since: (id, key) => seen.get(id)?.since.get(key) ?? null,
    check: text => ({ fields: ruleOf(text).fields }),
    valueFor(rule, key) { const share = symbols.get(key) ?? { key, symbol: key }; return ruleOf(rule).run(readerOf(itemOf(share, board.elapsed()))); },
  };
}
