/**
 * Currency, metals, crypto, economy and news. These are the same sources, checks and fallbacks
 * Market_S uses, run by the same refresh engine, with this program's database as its memory.
 */
import { createRefreshEngine, createRequestQueue } from '../../../src/market-s/refresh/engine.js';
import { describeItem, PROVIDER_GAPS } from '../../../src/market-s/refresh/sourcePlan.js';
import { METALS } from '../../../src/market-s/data/metals.js';
import { FEEDS, joinStories, topicsOf } from '../../../src/market-s/data/news.js';
import { RATE_CODES } from '../../../src/market-s/data/rates.js';
import { getJson, isIsoDate } from '../../../src/market-s/data/http.js';
import { dayNumber } from '../clock.mjs';

export const NEWS = Object.keys(FEEDS).map(name => 'news:' + name);
export const WORLD_ITEMS = ['rates', 'daystart', ...Object.keys(METALS).map(symbol => 'metal:' + symbol), 'crypto', 'policy', 'inflation', 'growth', ...NEWS];
const HEALTH_OF = id => (id === 'rates' || id === 'daystart' ? 'rates' : id.startsWith('metal:') ? 'metals' : id === 'crypto' ? 'crypto' : id.startsWith('news:') ? 'news' : 'economy');

export function createWorld({ store, clock, health, describe = describeItem, onChange = () => {}, log = () => {} }) {
  const storage = {
    get: key => store.doc('engine', key)?.value ?? null,
    set: (key, value) => { try { store.putDoc('engine', key, { value }); } catch (error) { log('World prices were not kept: ' + error.message); } },
  };
  /** The usual order of sources, with the one you chose under Data > Settings in front. */
  function inOrder(id) {
    const item = describe(id), first = store.doc('settings', 'order')?.[HEALTH_OF(id)], at = first && item ? item.sources.findIndex(source => source.id === first || source.provider === first) : -1;
    return at > 0 ? { ...item, sources: [item.sources[at], ...item.sources.filter((_, index) => index !== at)] } : item;
  }
  const engine = createRefreshEngine({
    describeItem: inOrder, clock: clock.now, storage, timeoutMs: 15_000,
    queue: createRequestQueue({ clock: clock.now, gaps: PROVIDER_GAPS }),
  });
  const seen = new Map();
  engine.subscribe(() => {
    for (const id of WORLD_ITEMS) {
      const state = engine.read(id);
      const mark = `${state.okAt}|${state.failures}`;
      if (state.busy || seen.get(id) === mark) continue;
      const first = !seen.has(id);
      seen.set(id, mark);
      if (state.failures) health.failed(HEALTH_OF(id), new Error(`${state.error ?? 'no answer'} (${id})`));
      else if (state.okAt && !(first && state.retained)) { health.ok(HEALTH_OF(id)); try { keep(id, state.value); } catch (error) { log(`${id} was not kept: ${error.message}`); } }
      onChange(id);
    }
  });

  /** What the engine forgets after 45 days is kept here for good. */
  function keep(id, value) {
    if (id === 'rates') {
      for (const code of RATE_CODES) {
        store.putSeries('usd:' + code, value.dates.map((date, index) => [dayNumber(date), value.rates[code]?.[index]]).filter(row => row[1] > 0));
      }
    } else if (id.startsWith('metal:')) store.putSeries(id, [[dayNumber(new Date(value.at).toISOString().slice(0, 10)), value.usd]]);
    else if (id === 'crypto') for (const [code, coin] of Object.entries(value.coins)) store.putSeries('coin:' + code, [[dayNumber(new Date(value.at).toISOString().slice(0, 10)), coin.usd]]);
    else if (id.startsWith('news:')) {
      store.together(() => {
        for (const item of value.items) store.run('INSERT INTO news VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', item.url, item.at, item.title, item.url, item.publisher, topicsOf(item).join(','), '');
      });
    }
  }
  return {
    start() { engine.watch(WORLD_ITEMS); engine.start(); },
    stop: () => engine.stop(),
    read: id => engine.read(id),
    value: id => engine.read(id).value,
    /** Whom it asks for an item, in order. */
    sourcesOf: id => inOrder(id)?.sources.map(({ id: source, label }) => ({ id: source, label })) ?? [],
    refresh: () => engine.refresh(WORLD_ITEMS),
    /** Daily rates since 1999, Oman's rial included. Half a year at a time, and it carries on where it stopped. */
    async loadLongHistory(load = (from, to) => getJson('frankfurter', `https://api.frankfurter.dev/v2/rates?base=USD&quotes=${RATE_CODES.join(',')}&from=${from}&to=${to}`, AbortSignal.timeout(60_000), 4 * 1024 * 1024)) {
      const done = new Set(store.doc('progress', 'rates')?.done ?? []);
      let added = 0;
      for (let year = Number(clock.today().slice(0, 4)); year >= 1999; year -= 1) {
        for (const [half, from, to] of [['b', '07-01', '12-31'], ['a', '01-01', '06-30']]) {
          const start = `${year}-${from}`, name = year + half;
          if (done.has(name) || start > clock.today()) continue;
          const byCode = new Map();
          for (const row of await load(start, `${year}-${to}`)) {
            const weekend = [0, 6].includes(new Date(row?.date).getUTCDay());
            if (row?.base !== 'USD' || !RATE_CODES.includes(row.quote) || !isIsoDate(row.date) || weekend || !(row.rate > 0)) continue;
            if (!byCode.has(row.quote)) byCode.set(row.quote, []);
            byCode.get(row.quote).push([dayNumber(row.date), row.rate]);
          }
          for (const [code, rows] of byCode) { store.putSeries('usd:' + code, rows); added += rows.length; }
          // The newest half-year is not over yet.
          if (`${year}-${to}` < clock.today()) { done.add(name); store.putDoc('progress', 'rates', { done: [...done] }); }
        }
      }
      return `${added.toLocaleString('en-IN')} daily rates added`;
    },
    joinStories,
  };
}
