/** Funds as tables: groups, figures, rank in category, one fund's page, and search. */
import { byYear, falls, growth, lineStats, rolling } from './calc/line.mjs';
import { familyOf, GROUP_ORDER, kindOf, planOf, plainName } from './calc/fundKinds.mjs';
import { findFunds } from '../../src/market-s/data/funds.js';
import { fundKey } from './sources/funds.mjs';

const isBuyable = row => row.plan !== undefined;
export const RANKS = Object.freeze({ year: '1 year', year3: '3 years', year5: '5 years', roll3: 'Rolling 3 years' });

export function createFundBook({ store, clock, funds, live, log = () => {} }) {
  let book = null, bookDay = null;
  const stats = new Map();
  /** All schemes with their kind. Read again after each day's list. */
  function all() {
    const mark = store.get('SELECT COUNT(*) AS n, MAX(day) AS day FROM schemes'), id = mark.n + '|' + mark.day;
    if (bookDay !== id) {
      book = new Map(funds.all().map(row => { const [group, kind] = kindOf(row.category, row.name); return [row.code, { ...row, group, kind, ...(planOf(row.name) ?? {}), short: plainName(row.name) }]; }));
      bookDay = id;
    }
    return book;
  }
  /** What there is to choose from, with how many funds in each. */
  function kinds() {
    const groups = new Map(GROUP_ORDER.map(name => [name, new Map()]));
    for (const row of all().values()) if (isBuyable(row)) { const kind = groups.get(row.group); kind.set(row.kind, (kind.get(row.kind) ?? 0) + 1); }
    return [...groups].filter(([, rows]) => rows.size).map(([group, rows]) => ({ group, kinds: [...rows].map(([kind, count]) => ({ kind, count })).sort((a, b) => a.kind.localeCompare(b.kind)) }));
  }
  const heldRows = code => store.all('SELECT day,nav AS c FROM navs WHERE code=? ORDER BY day', code);
  const isHeld = code => Boolean(store.get("SELECT 1 AS x FROM coverage WHERE key=? AND kind='nav'", String(code)));
  function statsOf(code) {
    const last = store.get('SELECT MAX(day) AS day FROM navs WHERE code=?', code)?.day;
    if (!last || !isHeld(code)) return null;
    if (stats.get(code)?.day !== last) stats.set(code, lineStats(heldRows(code)));
    return stats.get(code);
  }

  const chosen = ({ group, kind, plan, option }) => [...all().values()].filter(row => isBuyable(row) && row.group === group && (!kind || row.kind === kind) && (group === 'ETF' || row.plan === plan) && row.option === option);
  const wanted = { group: 'Equity', kind: 'Flexi cap', plan: 'direct', option: 'growth' };
  /** One category. Histories that are missing are fetched in the background, and the page hears about each batch. */
  async function table(filter, rankBy = 'year3') {
    const by = RANKS[rankBy] ? rankBy : 'year3', rows = [], missing = [];
    for (const row of chosen({ ...wanted, ...filter })) {
      const figures = statsOf(row.code);
      if (!figures) missing.push(row.code);
      rows.push({ key: fundKey(row.code), code: row.code, name: row.short, full: row.name, house: row.house, kind: row.kind, nav: row.nav, day: row.day, change: figures?.pc ? row.nav / figures.pc - 1 : null, ...pickStats(figures) });
      if (rows.length % 40 === 0) await new Promise(resolve => setImmediate(resolve));
    }
    const ranked = rows.filter(row => row[by] !== null && row[by] !== undefined).sort((a, b) => b[by] - a[by]);
    ranked.forEach((row, index) => { row.rank = index + 1; });
    fetchMissing(missing);
    return { rows, ranked: ranked.length, by, missing: missing.length, loading: queue.length > 0 };
  }
  const pickStats = figures => Object.fromEntries(['month', 'month3', 'year', 'year3', 'year5', 'whole', 'roll3', 'roll3Low', 'fall', 'swings', 'first', 'trend'].map(name => [name, figures?.[name] ?? null]));

  let queue = [], working = false;
  const failed = new Map();
  function fetchMissing(codes) {
    const now = clock.now();
    // The category on screen goes first.
    queue = [...new Set([...codes, ...queue])].filter(code => now - (failed.get(code) ?? 0) > 3_600_000);
    if (working || !queue.length) return;
    working = true;
    (async () => {
      let done = 0, failures = 0;
      while (queue.length && failures < 5) {
        const batch = queue.splice(0, 4), before = failures;
        await Promise.all(batch.map(code => funds.history(code, { background: true }).then(() => { done += 1; }, error => { failed.set(code, clock.now()); if (error.status !== 404) failures += 1; })));
        if (failures === before) failures = 0;
        if (done % 8 === 0 || !queue.length) live.tell('funds', { left: queue.length });
      }
      if (failures >= 5) { queue = []; log('Fund histories paused: MFapi did not answer'); live.tell('funds', { left: 0 }); }
    })().catch(error => log('Fund histories stopped: ' + error.message)).finally(() => { working = false; });
  }

  async function page(code) {
    await funds.history(code);
    const row = all().get(code) ?? { ...funds.get(code), group: 'Other', kind: 'Other', short: plainName(funds.get(code)?.name ?? '') }, rows = heldRows(code), figures = lineStats(rows);
    const peers = row.plan ? await table({ group: row.group, kind: row.kind, plan: row.plan, option: row.option }, 'year3') : null, own = peers?.rows.find(item => item.code === code);
    const family = familyOf(row.name ?? ''), others = [...all().values()].filter(item => item.code !== code && item.house === row.house && isBuyable(item) && familyOf(item.name) === family).map(item => ({ code: item.code, name: item.name, plan: item.plan, option: item.option }));
    const known = peers?.rows.filter(item => item.year3 !== null) ?? [], middle = name => { const values = known.map(item => item[name]).filter(value => value !== null).sort((a, b) => a - b); return values.length ? values[Math.floor(values.length / 2)] : null; };
    return {
      code, key: fundKey(code), about: { name: row.name, short: row.short, house: row.house, group: row.group, kind: row.kind, plan: row.plan ?? null, option: row.option ?? null, isin: row.isin, nav: row.nav, day: row.day },
      figures, rows, years: byYear(rows).slice(-12), falls: falls(rows, 5), rolling: Object.fromEntries([12, 36, 60].map(months => [months / 12, rolling(rows, months)])),
      since: Object.fromEntries([['year10', 120]].map(([name, months]) => [name, growth(rows, months)])),
      rank: own?.rank ?? null, ranked: peers?.ranked ?? 0, waiting: peers?.missing ?? 0, middle: { year: middle('year'), year3: middle('year3'), year5: middle('year5'), roll3: middle('roll3'), fall: middle('fall') }, others,
    };
  }
  let list = null, listOf = null;
  function search(query, limit = 6) {
    const now = all();
    if (listOf !== now) { listOf = now; list = [...now.values()].filter(isBuyable); }
    return String(query).trim().length < 3 ? [] : findFunds(list, query).slice(0, limit).map(row => ({ key: fundKey(row.code), symbol: row.short, name: [row.plan, row.option, row.kind].join(', '), kind: 'Fund', plan: row.plan, option: row.option }));
  }
  /** A fund as a symbol, for lists, alerts and tables. */
  const asSymbol = key => { const row = all().get(Number(key.slice(5))); return row ? { key, symbol: row.short, name: row.name, kind: 'Fund', isin: row.isin, plan: row.plan ?? null, option: row.option ?? null, group: row.group, fundKind: row.kind } : null; };
  return { kinds, table, page, search, asSymbol, statsOf, fetchMissing, forget() { stats.clear(); bookDay = null; } };
}
