/** When each source last answered, last failed, and how often it was asked today. */
export const SOURCES = Object.freeze({
  'upstox-stream': ['Upstox stream', 'live prices, order book'], upstox: ['Upstox data', 'price history, options, companies'],
  nse: ['NSE\'s own service', 'prices without a token, index value, a second price history'], mfapi: ['MFapi', 'fund NAV'], amfi: ['AMFI', 'fund NAV when MFapi is down'], rates: ['Currency rates', 'Frankfurter, then two backups'],
  metals: ['Metals', 'gold-api, then a backup'], crypto: ['Crypto', 'Binance, then Coinbase'], economy: ['Economy', 'BIS and World Bank'], news: ['News', 'Pulse, Mint, BusinessLine, RBI'],
  shared: ['Shared lists', 'lists from family and friends'],
});

export function createHealth({ store, clock }) {
  const state = new Map(store.all('SELECT * FROM health').map(row => [row.source, { ...row }]));
  const dirty = new Set();
  const of = source => {
    const day = Number(clock.today().replaceAll('-', ''));
    let row = state.get(source);
    if (!row) state.set(source, row = { source, ok: null, failed: null, error: null, day, calls: 0 });
    if (row.day !== day) { row.day = day; row.calls = 0; }
    dirty.add(source);
    return row;
  };
  return {
    ok(source) { const row = of(source); row.ok = clock.now(); row.calls += 1; row.error = null; },
    failed(source, error) { const row = of(source); row.failed = clock.now(); row.calls += 1; row.error = String(error?.message ?? error).slice(0, 200); },
    list: () => Object.entries(SOURCES).map(([id, [label, use]]) => {
      const row = state.get(id) ?? {};
      return { id, label, use, ok: row.ok ?? null, failed: row.failed ?? null, error: row.error ?? null, calls: row.day === Number(clock.today().replaceAll('-', '')) ? row.calls : 0 };
    }),
    save() {
      store.together(() => { for (const source of dirty) { const row = state.get(source); store.run('INSERT OR REPLACE INTO health VALUES (?,?,?,?,?,?)', row.source, row.ok, row.failed, row.error, row.day, row.calls); } });
      dirty.clear();
    },
  };
}
