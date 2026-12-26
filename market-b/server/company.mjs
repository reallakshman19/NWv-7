/** What companies report: ratios, accounts, owners and events. Kept for good, and turned into one short set of figures a share. */
import { figuresOf, GROWING, joinLines, periodsOf, quarterView, readAction, SHAPES } from './calc/company.mjs';
import { addDays, dayNumber, istDate } from './clock.mjs';

const DAY = 86_400_000;
/** part: [address, extra parameters, days until it is asked for again] */
const PARTS = Object.freeze({
  ratios: ['key-ratios', {}, 6], income: ['income-statement', { time_period: 'yearly', fs: true }, 14], quarters: ['income-statement', { time_period: 'quarterly' }, 6],
  balance: ['balance-sheet', { fs: true }, 30], cash: ['cash-flow', { fs: true }, 30], owners: ['share-holdings', {}, 14], profile: ['profile', {}, 90], peers: ['competitors', {}, 90],
});
/** A group's figures come first. A company with no subsidiaries has only its own. */
const STATEMENTS = new Set(['income', 'quarters', 'balance', 'cash']);
const FOR_SCREENS = ['ratios', 'income', 'quarters', 'balance', 'cash', 'owners', 'profile'];
const ACTION_DAYS = 6;
const isEmpty = value => !value || !Object.keys(value).length;

export function createCompanies({ store, clock, upstox, nse, symbols, live, hasToken, log = () => {} }) {
  let figures = new Map();
  const readFigures = () => { figures = new Map(store.all("SELECT isin,json FROM company WHERE part='figures'").map(row => [row.isin, JSON.parse(row.json)])); };
  readFigures();
  const row = (isin, part) => { const held = store.get('SELECT json,t FROM company WHERE isin=? AND part=?', isin, part); return held ? { value: JSON.parse(held.json), t: held.t } : null; };
  const put = (isin, part, value) => store.run('INSERT OR REPLACE INTO company VALUES (?,?,?,?)', isin, part, JSON.stringify(value), clock.now());
  const isStale = (isin, part) => { const held = store.get('SELECT t FROM company WHERE isin=? AND part=?', isin, part); return !held || clock.now() - held.t > (part === 'actions' ? ACTION_DAYS : PARTS[part][2]) * DAY; };

  async function fetchPart(isin, part, background) {
    const [address, params] = PARTS[part], shape = SHAPES[part];
    let fresh = null, kind = null;
    for (const type of STATEMENTS.has(part) ? ['consolidated', 'standalone'] : [null]) {
      try { fresh = shape(await upstox.company(isin, address, type ? { type, ...params } : params, background)); kind = type; }
      // The source has nothing on this company. That is an answer too, so it isn't asked again tomorrow.
      catch (error) { if (![400, 404].includes(error.status)) throw error; fresh = null; }
      if (!isEmpty(fresh)) break;
    }
    const was = row(isin, part), held = was?.value;
    if (isEmpty(fresh)) { put(isin, part, held ?? { data: null }); return; }
    // A year's figures of the group must not be mixed with the company's own.
    const next = { data: GROWING.has(part) && held?.data && held.kind === kind ? joinLines(held.data, fresh) : fresh, kind };
    // The source gives no result dates. The day a new quarter first shows up here is the next best thing.
    if (part === 'quarters') next.newOn = held?.data && periodsOf(fresh)[0] > (periodsOf(held.data)[0] ?? 0) ? dayNumber(clock.today()) : held?.newOn ?? null;
    put(isin, part, next);
  }
  /** Dividends, splits, bonuses and the like, from NSE. This part needs no token. */
  async function fetchActions(share) {
    // This tool reads the symbol like a web address, so the & of M&M must be written %26.
    const reply = await nse.actions(encodeURIComponent(share.symbol), '2000-01-01', addDays(clock.today(), 365));
    put(share.isin, 'actions', { data: (reply.actions ?? []).map(readAction).filter(Boolean).sort((a, b) => a.day - b.day) });
  }
  const actionsOf = isin => row(isin, 'actions')?.value.data ?? [];
  const freshActions = async share => { if (isStale(share.isin, 'actions')) await fetchActions(share); return actionsOf(share.isin); };

  function partsOf(isin) {
    const out = {};
    for (const held of store.all('SELECT part,json,t FROM company WHERE isin=?', isin)) if (held.part !== 'figures') { const value = JSON.parse(held.json); out[held.part] = value.data ?? undefined; out[held.part + 'At'] = held.t; out[held.part + 'Kind'] = value.kind ?? null; }
    return out;
  }
  const pricesOf = key => store.all('SELECT day,c FROM candles_day WHERE key=? AND day>=? ORDER BY day', key, 20_200_101);
  function count(share) {
    const parts = partsOf(share.isin); if (isEmpty(parts)) return null;
    const next = figuresOf(parts, pricesOf(share.key), parts.ratiosAt ? dayNumber(istDate(parts.ratiosAt)) : null, dayNumber(clock.today()));
    figures.set(share.isin, next); put(share.isin, 'figures', next);
    return next;
  }

  const flights = new Map();
  /** Brings what is out of date. Returns the first problem instead of failing, so held figures still show. */
  function load(share, { parts = Object.keys(PARTS), background = false, actions = true } = {}) {
    const id = share.isin + background;
    if (!flights.has(id)) flights.set(id, (async () => {
      let problem = null, changed = false;
      const work = hasToken() ? parts.filter(part => isStale(share.isin, part)).map(part => fetchPart(share.isin, part, background)) : [];
      if (actions && share.key.startsWith('NSE_EQ|') && isStale(share.isin, 'actions')) work.push(fetchActions(share));
      for (const result of await Promise.allSettled(work)) if (result.status === 'rejected') problem ??= result.reason; else changed = true;
      if (changed || !figures.has(share.isin)) count(share);
      return problem;
    })().finally(() => flights.delete(id)));
    return flights.get(id);
  }

  // ---- background ----
  let running = false, stopped = false;
  const backlog = { total: 0, left: 0 };
  async function each(list, workers, work) {
    let failures = 0;
    await Promise.all(Array.from({ length: workers }, async () => {
      while (list.length && !stopped && failures < 6) {
        const share = list.shift(), problem = await work(share).catch(error => error);
        if (problem?.code === 'token') { list.length = 0; return; }
        failures = problem ? failures + 1 : 0;
      }
    }));
    return failures < 6;
  }
  /** Figures for the screens, the most traded shares first. About seven requests a company, so the first round takes hours. */
  async function fillInBackground(orderOf) {
    if (running || !hasToken()) return;
    running = true;
    try {
      const list = orderOf().map(symbols.get).filter(share => share?.isin?.startsWith('INE') && share.segment === 'NSE_EQ' && ['EQ', 'BE'].includes(share.type) && FOR_SCREENS.some(part => isStale(share.isin, part)));
      backlog.total = list.length;
      const all = await each(list, 3, async share => {
        backlog.left = list.length;
        const problem = await load(share, { parts: FOR_SCREENS, background: true, actions: false });
        if (list.length % 25 === 0) live.tell('company', { left: list.length });
        return problem;
      });
      backlog.left = list.length;
      if (!all) log('Company figures paused: the source did not answer');
    } finally { running = false; }
  }
  /** NSE answers one share at a time, so this covers your own shares and the most traded ones. */
  async function fillActions(keys) {
    const list = keys.map(symbols.get).filter(share => share?.isin && share.segment === 'NSE_EQ' && isStale(share.isin, 'actions')), total = list.length;
    const all = await each(list, 1, async share => { await fetchActions(share); if (figures.has(share.isin)) count(share); });
    if (!all) throw new Error('NSE did not answer');
    live.tell('company', {});
    return `${total} shares`;
  }

  return {
    figures: isin => figures.get(isin) ?? null, load, count, actionsOf, freshActions, partsOf, fillInBackground, fillActions, pricesOf,
    backlog: () => ({ ...backlog, running, held: figures.size }),
    /** Everything that happens to these shares between two days, oldest first. */
    events(shares, from, to) {
      return shares.flatMap(share => actionsOf(share.isin).filter(item => item.day >= from && item.day <= to).map(item => ({ ...item, key: share.key, symbol: share.symbol, name: share.name }))).sort((a, b) => a.day - b.day || a.symbol.localeCompare(b.symbol));
    },
    /** The newest quarter of each share, next to the one before and the same one a year earlier. */
    results: shares => shares.map(share => { const held = row(share.isin, 'quarters'), view = quarterView(held?.value.data); return view ? { key: share.key, symbol: share.symbol, name: share.name, newOn: held.value.newOn ?? null, group: held.value.kind === 'consolidated', ...view } : null; }).filter(Boolean),
    isWaiting: share => !row(share.isin, 'quarters'),
    withQuarters: () => store.all("SELECT isin FROM company WHERE part='quarters'").map(item => symbols.byIsin(item.isin)).filter(Boolean),
    withActions: () => store.all("SELECT isin FROM company WHERE part='actions'").map(item => symbols.byIsin(item.isin)).filter(Boolean),
    reload: readFigures, stop() { stopped = true; },
  };
}
