/** Puts the parts together: sources, prices, history, scans, alerts, options and the timetable. */
import fs from 'node:fs';
import path from 'node:path';
import { topicsOf } from '../../src/market-s/data/news.js';
import { pairView } from '../../src/market-s/data/rates.js';
import { METALS, metalChange, metalIn } from '../../src/market-s/data/metals.js';
import { createAlerts } from './alerts.mjs';
import { createBoard, STEPS } from './board.mjs';
import { createBrief } from './brief.mjs';
import { createCompanies } from './company.mjs';
import { createExports } from './exports.mjs';
import { createFundBook } from './fundBook.mjs';
import { addDays, createClock, dayNumber, dayText, istDate, weekday } from './clock.mjs';
import { bookOf, valuedAt } from './calc/company.mjs';
import { pivots } from './calc/indicators.mjs';
import { createHealth } from './health.mjs';
import { createHistory, MINUTE_DAYS } from './history.mjs';
import { createJobs } from './jobs.mjs';
import { createLive, isListed } from './live.mjs';
import { createOptions } from './options.mjs';
import { createPast } from './past.mjs';
import { createPhone } from './phone.mjs';
import { createPortfolio } from './portfolio.mjs';
import { createScans } from './scans.mjs';
import { createSecondHistory } from './secondHistory.mjs';
import { createShared } from './shared.mjs';
import { createFunds } from './sources/funds.mjs';
import { createNse } from './sources/nse.mjs';
import { createNewer } from './newer.mjs';
import { createUpstox } from './sources/upstox.mjs';
import { createWorld } from './sources/world.mjs';
import { createStore } from './store.mjs';
import { createSymbols, isShareRow, NIFTY, pairKey, paperOf } from './symbols.mjs';

export const FIRST_LIST = Object.freeze({
  name: 'My list',
  keys: [NIFTY, 'NSE_INDEX|Nifty Bank', 'NSE_INDEX|India VIX', 'BSE_INDEX|SENSEX', 'NSE_EQ|INE002A01018', 'NSE_EQ|INE040A01034', 'NSE_EQ|INE009A01021', pairKey('USD', 'INR'), pairKey('OMR', 'INR'), 'METAL|XAU'],
});
const VALUE_INDICES = ['Nifty 50', 'Nifty Next 50', 'Nifty 500', 'Nifty Midcap 150', 'Nifty Smallcap 250', 'Nifty Bank', 'Nifty IT', 'Nifty FMCG', 'Nifty Auto', 'Nifty Pharma', 'Nifty Metal', 'Nifty Financial Services', 'Nifty Realty', 'Nifty Energy', 'Nifty PSU Bank'];
const SECTORS = ['Nifty Bank', 'Nifty IT', 'Nifty Auto', 'Nifty Pharma', 'Nifty Healthcare', 'Nifty FMCG', 'Nifty Metal', 'Nifty Energy', 'Nifty Oil and Gas', 'Nifty Realty', 'Nifty Financial Services', 'Nifty PSU Bank', 'Nifty Private Bank', 'Nifty Media', 'Nifty Consumer Durables', 'Nifty Infra'];
const MINUTE = 60_000, HELD = 'What this PC holds, with its date';

export function createApp({ paths, tokens, now = Date.now, fetchImpl = fetch, WebSocketImpl, wait, haste, describe, makeWorld = createWorld, log = () => {} }) {
  const store = createStore(paths.database, { now });
  let holidays = new Map();
  const loadHolidays = () => { holidays = new Map(store.all('SELECT day,name FROM holidays').map(row => [dayText(row.day), row.name])); };
  loadHolidays();
  const clock = createClock({ now, holidays: () => holidays });
  const health = createHealth({ store, clock });
  const upstox = createUpstox({ tokens, fetchImpl, health, now, wait, haste });
  const nse = createNse({ fetchImpl, health, now, wait, haste });
  const live = createLive({ clock, store, upstox, tokens, health, log, ...(WebSocketImpl ? { WebSocketImpl } : {}) });
  const symbols = createSymbols({ store, upstox, clock, book: live.book, fundOf: key => fundBook.asSymbol(key) });
  const funds = createFunds({ store, clock, health, live, fetchImpl, now, wait, haste });
  const fundBook = createFundBook({ store, clock, funds, live, log });
  symbols.load();
  const hasToken = () => Boolean(tokens.read());
  const companies = createCompanies({ store, clock, upstox, nse, symbols, live, hasToken, log });
  const history = createHistory({ store, upstox, clock, book: live.book, symbols, second: createSecondHistory({ nse, symbols, companies, clock }), isMine: key => live.keptKeys().has(key), log });
  /** With nothing but price bars, the industries of the sector map are asked for too. */
  const board = createBoard({ clock, store, live, symbols, upstox, nse, history, tokens, extras: () => ['BSE_INDEX|SENSEX', ...SECTORS.map(name => symbols.indexByName(name)?.key).filter(Boolean)], log });
  const portfolio = createPortfolio({ store, clock, symbols, live, history, funds, fundBook, companies, log });
  const scans = createScans({ store, clock, live, symbols, board, history, ratios: companies.figures, mine: portfolio.keys });
  const past = createPast({ store, clock, scans, live, log });
  const phone = createPhone({ folder: paths.secrets, clock, fetchImpl, wait, log, onChange: () => live.tell('phone', {}) });
  const alerts = createAlerts({ store, clock, live, scans, symbols, mine: portfolio.keys, log, onFire: phone.tell });
  /** Industry indices for the sector map. */
  const sectors = () => SECTORS.map(name => symbols.indexByName(name)).filter(Boolean).map(row => ({ key: row.key, name: row.name.replace(/^nifty\s+/i, '') }));
  const brief = createBrief({ store, clock, live, symbols, board, portfolio, nse, sectors, phone, log });
  const exports = createExports({ store, clock, scans, portfolio, folder: paths.exports });
  const shared = createShared({ store, symbols, fetchImpl, health });
  const newer = createNewer({ store, fetchImpl });
  const options = createOptions({ store, clock, upstox, live, symbols, log });
  const world = makeWorld({ store, clock, health, ...(describe ? { describe } : {}), onChange: showWorld, log });

  /** Currency, metals and coins become prices like any other. */
  function showWorld(id) {
    const rates = world.value('rates');
    if (id === 'rates' && rates) {
      for (const item of symbols.search('inr', 60).concat(symbols.search('omr', 60))) {
        if (!item.key.startsWith('FX|')) continue;
        const view = pairView(rates, item.symbol);
        if (view) live.put(item.key, { ltp: view.rate, prev: view.change === null ? null : view.rate / (1 + view.change), t: Date.parse(view.date + 'T00:00:00Z') }, 'rates');
      }
    }
    for (const symbol of Object.keys(METALS)) {
      const value = world.value('metal:' + symbol), rupees = value && metalIn(value, rates, 'INR');
      if ((id === 'rates' || id === 'daystart' || id === 'metal:' + symbol) && rupees) {
        const change = metalChange(value, world.value('daystart'));
        live.put('METAL|' + symbol, { ltp: rupees, prev: change === null ? null : rupees / (1 + change), usd: value.usd, t: value.at }, 'metals');
      }
    }
    const crypto = world.value('crypto');
    if (id === 'crypto' && crypto) for (const [code, coin] of Object.entries(crypto.coins)) live.put('COIN|' + code, { ltp: coin.usd, prev: coin.change === null ? null : coin.usd / (1 + coin.change), t: crypto.at }, 'crypto');
    live.tell('world', { id });
    if (id.startsWith('news')) freshNews();
  }
  /** Headlines that arrived since the last look go to the alerts. */
  const lastNews = () => store.get('SELECT MAX(rowid) AS last FROM news').last ?? 0;
  let newsRow = lastNews();
  function freshNews() {
    const rows = store.all('SELECT rowid AS row,title,source,topics,t FROM news WHERE rowid>? ORDER BY rowid', newsRow);
    if (rows.length) { newsRow = rows.at(-1).row; alerts.onNews(rows.filter(row => now() - row.t < 2 * 1440 * MINUTE)); }
  }

  if (!store.docs('list').length) store.putDoc('list', 'my-list', FIRST_LIST);
  const listKeys = () => [...new Set(store.docs('list').flatMap(list => list.keys ?? []))];
  function keepLists() {
    live.keep('lists', listKeys());
    // A fund has a price here once its history is held.
    fundBook.fetchMissing(listKeys().filter(key => key.startsWith('FUND|')).map(key => Number(key.slice(5))).filter(code => !fundBook.statsOf(code)));
  }
  live.keep('always', [NIFTY, 'NSE_INDEX|Nifty Bank', 'NSE_INDEX|India VIX']);
  keepLists();
  portfolio.changed();
  alerts.load();
  live.onPrices(alerts.onPrices);

  // ---- timetable ----
  const order = () => {
    const first = new Set([...live.keptKeys()].filter(isListed)), futures = symbols.withFutures();
    const traded = symbols.shares().map(row => { const quote = live.get(row.key); return [quote?.v ? quote.v * quote.ltp : 0, row.key]; }).sort((a, b) => b[0] - a[0]).map(([, key]) => key);
    return [...new Set([...first, ...symbols.indices().map(row => row.key), ...traded.filter(key => futures.has(key)), ...traded])];
  };
  const fill = () => {
    history.fillInBackground(order).catch(error => log('History stopped: ' + error.message));
    companies.fillInBackground(order).catch(error => log('Company figures stopped: ' + error.message));
  };

  async function saveFlows() {
    let days = 0;
    for (const [who, kinds] of [['fii', ['NSE_EQ|CASH', 'NSE_FO|INDEX_FUTURES', 'NSE_FO|INDEX_OPTIONS', 'NSE_FO|STOCK_FUTURES', 'NSE_FO|STOCK_OPTIONS']], ['dii', ['NSE_EQ|CASH']]]) {
      for (const kind of kinds) {
        const rows = await upstox.flows(who, kind);
        store.together(() => { for (const row of rows) store.run('INSERT OR REPLACE INTO flows VALUES (?,?,?,?,?)', `${who}|${kind}`, dayNumber(istDate(row.t)), row.buy, row.sell, JSON.stringify(row.raw)); });
        days = Math.max(days, rows.length);
      }
    }
    return `${days} days`;
  }
  const putIndexDay = rows => store.together(() => {
    for (const row of rows) if (row.indexName && row.date) store.run('INSERT OR REPLACE INTO index_value VALUES (?,?,?,?,?,?)', row.indexName, dayNumber(row.date), row.close ?? null, row.pe || null, row.pb || null, row.divYield || null);
  });
  async function saveIndexDay() {
    const date = clock.latestClose(), day = await nse.indexDay(date);
    if (day.date !== date) throw new Error(`NSE has not published ${date} yet`);
    putIndexDay(day.indices);
    const breadth = await nse.breadth(date);
    store.run('INSERT OR REPLACE INTO breadth VALUES (?,?,?,?)', dayNumber(breadth.date), breadth.advances, breadth.declines, breadth.unchanged);
    return `${day.indices.length} indices for ${date}`;
  }
  /** Two years of index P/E, which is all NSE keeps here. From then on this program keeps its own. */
  async function backfillIndexValue() {
    const done = new Set(store.doc('progress', 'index-value')?.done ?? []);
    for (const name of VALUE_INDICES) {
      if (done.has(name)) continue;
      try {
        const year = await nse.indexHistory(name);
        putIndexDay(year.data);
        try { putIndexDay((await nse.indexHistory(name, addDays(year.from_date, -1))).data); } catch (error) { if (error.code !== 'empty') throw error; }
      } catch (error) { if (error.code !== 'empty') throw error; }
      done.add(name); store.putDoc('progress', 'index-value', { done: [...done] });
    }
    return `${done.size} indices`;
  }
  async function saveHolidays() {
    const rows = (await upstox.holidays()).filter(row => row.closed_exchanges?.includes('NSE'));
    store.together(() => { for (const row of rows) store.run('INSERT OR REPLACE INTO holidays VALUES (?,?,?)', dayNumber(row.date), row.description, row.closed_exchanges.join(',')); });
    loadHolidays();
    return `${rows.length} NSE holidays`;
  }
  async function saveIpos() {
    const known = new Map(store.all('SELECT id,json FROM ipos').map(row => [row.id, JSON.parse(row.json).listing_price])); let count = 0, listed = [];
    for (const status of ['open', 'upcoming', 'closed', 'listed']) {
      const rows = (await upstox.ipos(status)).map(row => ({ ...row, ...(known.get(row.id) ? { listing_price: known.get(row.id) } : {}) }));
      count += rows.length; if (status === 'listed') listed = rows;
      store.together(() => { for (const row of rows) store.run('INSERT INTO ipos VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET status=excluded.status,json=excluded.json,t=excluded.t', row.id, status, JSON.stringify(row), now()); });
    }
    // The list leaves out how an issue opened. That is asked once for each, the newest first.
    for (const issue of listed.filter(row => !(Number(row.listing_price) > 0)).sort((a, b) => String(b.bidding_end_date).localeCompare(String(a.bidding_end_date))).slice(0, 20)) {
      try { const more = await upstox.ipo(issue.id); if (Number(more?.listing_price) > 0) store.run('UPDATE ipos SET json=? WHERE id=?', JSON.stringify({ ...issue, listing_price: Number(more.listing_price), cut_off_price: more.cut_off_price ?? null }), issue.id); } catch { break; }
    }
    const today = clock.today();
    alerts.onIpos(store.all("SELECT json FROM ipos WHERE status='open'").map(row => JSON.parse(row.json)).filter(issue => String(issue.bidding_end_date ?? '').slice(0, 10) === today));
    return `${count} issues`;
  }
  async function saveShareNews() {
    const shares = [...live.keptKeys()].filter(key => key.startsWith('NSE_EQ|')).slice(0, 60);
    if (!shares.length) return 'No shares on your lists';
    let count = 0;
    for (let at = 0; at < shares.length; at += 20) {
      for (const [key, rows] of await upstox.news(shares.slice(at, at + 20))) {
        for (const row of Array.isArray(rows) ? rows : []) {
          if (!/^https:\/\//.test(row.article_link ?? '') || !row.published_time || !row.heading) continue;
          const held = store.get('SELECT keys FROM news WHERE id=?', row.article_link);
          const keys = new Set((held?.keys ?? '').split(',').filter(Boolean)).add(key);
          store.run('INSERT INTO news VALUES (?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET keys=excluded.keys', row.article_link, row.published_time, String(row.heading).slice(0, 300), row.article_link, 'Upstox', topicsOf({ title: row.heading, url: row.article_link }).join(','), [...keys].join(','));
          count += 1;
        }
      }
    }
    freshNews();
    return `${count} stories`;
  }
  function clean() {
    const days = store.doc('settings', 'keep') ?? {}, before = count => dayNumber(addDays(clock.today(), -count));
    store.run('DELETE FROM candles_min WHERE t<?', Math.floor(now() / MINUTE) - (days.minutes ?? MINUTE_DAYS) * 1440);
    store.run("UPDATE coverage SET first=MAX(first,?) WHERE kind='min'", before(days.minutes ?? MINUTE_DAYS));
    store.run("DELETE FROM snaps WHERE kind='chain' AND t<?", now() - (days.options ?? 60) * 1440 * MINUTE);
    store.run("DELETE FROM snaps WHERE kind='first15' AND t<?", before(30));
    brief.tidy();
    store.run('DELETE FROM news WHERE t<?', now() - (days.news ?? 90) * 1440 * MINUTE);
    store.run('DELETE FROM alert_log WHERE t<?', now() - 365 * 1440 * MINUTE);
  }
  function backup(name = clock.today()) {
    live.saveBook();
    const { bytes } = store.backup(paths.backups, name);
    return `${(bytes / 1048576).toFixed(0)} MB`;
  }

  const jobs = createJobs({
    store, clock, log, onChange: id => live.tell('job', { id }),
    jobs: [
      { id: 'symbols', label: 'Symbol lists', at: ['08:30'], days: 'all', run: async () => { const note = await symbols.refresh(); showWorld('rates'); portfolio.changed(); alerts.load(); fill(); return note; } },
      // Before the slow ones: on a new PC a file with funds can only be read once the fund list is here.
      { id: 'nav', label: 'Fund NAVs', at: ['05:15', '10:15', '21:15'], days: 'all', run: async () => { const note = await funds.refreshAll(); portfolio.changed(); return note; } },
      { id: 'holidays', label: 'Exchange holidays', at: ['08:32'], days: 'all', ready: hasToken, run: saveHolidays },
      { id: 'warm', label: 'Averages for the scans', at: ['08:45'], days: 'trading', run: async () => `${(await history.warm(symbols.shares().map(row => row.key))).toLocaleString('en-IN')} shares` },
      { id: 'close', label: 'Closing bars', at: ['15:50'], days: 'trading', ready: () => symbols.count() > 1_000, run: async () => { const note = await board.closeDay(); fill(); return note; } },
      { id: 'brief', label: 'The day in brief', at: ['15:55'], days: 'trading', ready: () => symbols.count() > 1_000, run: () => brief.close() },
      { id: 'minutes', label: 'One-minute bars of your lists', at: ['16:00'], days: 'trading', run: async () => { const keys = [...live.keptKeys()].filter(isListed); for (const key of keys) await history.fillMinutes(key, 5, { background: true }); return `${keys.length} symbols`; } },
      { id: 'index-day', label: 'Index value and breadth', at: ['18:45', '20:45'], days: 'trading', run: saveIndexDay },
      { id: 'index-past', label: 'Two years of index P/E', at: ['19:00'], days: 'all', long: true, run: backfillIndexValue },
      { id: 'flows', label: 'FII and DII', at: ['18:45', '20:45'], days: 'trading', ready: hasToken, run: saveFlows },
      { id: 'ipos', label: 'IPO list', at: ['09:05', '13:05', '17:05'], days: 'all', ready: hasToken, run: saveIpos },
      { id: 'events', label: 'Dividends, splits and bonuses', at: ['07:40'], days: 'all', long: true, ready: () => symbols.count() > 1_000, run: () => companies.fillActions([...new Set([...listKeys(), ...order().slice(0, 700)])]) },
      { id: 'share-news', label: 'News on your shares', at: ['08:40', '11:00', '13:00', '15:00', '18:00'], days: 'all', ready: hasToken, run: saveShareNews },
      { id: 'rates-past', label: 'Currency rates since 1999', at: ['03:30'], days: 'all', run: () => world.loadLongHistory() },
      { id: 'exports', label: 'Tables to files', get at() { return [exports.settings().at]; }, days: 'trading', ready: () => exports.settings().tables.length > 0, why: 'Nothing chosen. Data > Export', run: () => exports.write() },
      ...(newer.packaged ? [{ id: 'newer', label: 'Look for a newer version', at: ['08:20'], days: 'all', run: newer.look }] : []),
      { id: 'backup', label: 'Backup and tidy', at: ['23:45'], days: 'all', run: () => { clean(); return backup(); } },
    ],
  });

  const issues = new Map();

  const listsHere = () => ({ symbols: symbols.count() > 0, nav: Boolean(store.get('SELECT 1 AS x FROM schemes LIMIT 1')) });
  /** An import turns names into shares and funds, so it waits for a new PC's first lists. True when both are here. */
  async function knowNames() {
    for (const [id, here] of Object.entries(listsHere())) await (jobs.current(id) ?? (here ? null : jobs.runNow(id)));
    return Object.values(listsHere()).every(Boolean);
  }

  // ---- while the market trades ----
  const timers = new Set();
  const every = (ms, work, label) => {
    let busy = false;
    const timer = setInterval(async () => { if (busy) return; busy = true; try { await work(); } catch (error) { log(`${label}: ${error.message}`); } finally { busy = false; } }, ms);
    timers.add(timer);
  };
  let boardAt = 0, first = true;
  async function runBoard(force = false) {
    const session = clock.session(), minutes = store.doc('settings', 'speed')?.scans, gap = Math.max(hasToken() && !['nse', 'bars'].includes(board.info().step) ? 1 : 3, [1, 2, 5, 10].includes(minutes) ? minutes : 1) * MINUTE;
    // The first look comes at any hour, so a new PC shows the newest close before NSE opens again.
    if (!symbols.count() || (!force && ((session.phase === 'closed' && !first) || now() - boardAt < gap - 2_000))) return;
    boardAt = now();
    try { await board.pull(); } catch (error) { live.tell('board', board.info()); throw error; }
    first = false;
    alerts.onScans(scans.runSaved());
    live.tell('board', board.info());
  }

  /**
   * For each kind of data: who can bring it, in order, and who does now. The last name is always what this PC holds.
   * Claude and its connectors are on none of these lines.
   */
  function inUse() {
    const info = board.info(), token = tokens.status().state, sources = new Map(health.list().map(row => [row.id, row]));
    const noToken = { missing: 'Upstox needs a token', expired: 'The Upstox token ended', refused: 'Upstox refused the token' }[token] ?? null;
    const down = id => { const row = sources.get(id); return row?.error ? `${row.label}: ${row.error}` : null; };
    const line = (what, names, at, problem = null) => ({ what, names, at, problem });
    const world_ = (what, id) => {
      const state = world.read(id) ?? {}, names = [...new Set((world.sourcesOf?.(id) ?? []).map(source => source.label.replace(', second route', '')))], at = names.indexOf(state.sourceLabel?.replace(', second route', ''));
      return line(what, [...names, HELD], state.failures && state.value ? names.length : Math.max(0, at), state.failures ? state.error ?? 'no answer' : null);
    };
    const funds_ = sources.get('mfapi')?.error ? (!sources.get('amfi')?.error && sources.get('amfi')?.ok > sources.get('mfapi').failed - 5 * MINUTE ? 1 : 2) : 0, past_ = history.from();
    return [
      line('Prices', [STEPS.upstox, 'NSE\'s own service, a few minutes late', 'Price bars, only for what you follow', HELD], Math.max(0, Object.keys(STEPS).indexOf(info.step ?? (token === 'ready' ? 'upstox' : 'nse'))), token === 'ready' ? info.problem : info.step === 'nse' || !info.step ? noToken : info.problem),
      line('Daily price history', ['Upstox, no token needed', 'NSE\'s own service, two years', HELD], ['upstox', 'nse', 'held'].indexOf(past_.source), past_.problem),
      line('Options, order book, company accounts, FII and DII', ['Upstox, with your token', HELD], token === 'ready' && !down('upstox') ? 0 : 1, noToken ?? down('upstox')),
      line('Index P/E', ['NSE\'s own service', HELD], down('nse') ? 1 : 0, down('nse')),
      line('Fund NAVs', ['MFapi', 'AMFI', HELD], funds_, funds_ ? down('mfapi') : null),
      world_('Currency', 'rates'), world_('Gold and silver', 'metal:XAU'), world_('Coins', 'crypto'), world_('News', 'news:pulse'),
    ];
  }

  const app = {
    store, clock, health, upstox, nse, live, symbols, history, board, scans, alerts, phone, past, options, funds, fundBook, companies, portfolio, exports, shared, newer, world, jobs, tokens, paths, log,
    keepLists, knowNames, runBoard, backup, clean, fill,
    start() {
      live.start(); world.start(); jobs.start();
      every(5_000, async () => { const fresh = first; await runBoard(); if (fresh && !first) await board.fillRange(); }, 'Prices');
      every(10_000, async () => { if (!first) await board.fillNew(); }, 'New symbols');
      every(20_000, async () => { if (hasToken() && ['open', 'auction', 'late'].includes(clock.session().phase)) await options.snapKept(); }, 'Options');
      every(5 * MINUTE, () => { health.save(); if (clock.moving()) live.saveBook(); }, 'Saving');
      every(60 * MINUTE, () => fill(), 'History');
      timers.add(setTimeout(fill, 4_000));
    },
    async stop() {
      for (const timer of timers) { clearInterval(timer); clearTimeout(timer); }
      timers.clear(); jobs.stop(); history.stopBackground(); companies.stop(); phone.stop(); world.stop(); await past.stop(); live.stop();
      for (const [what, work] of [['Source times', health.save], ['Last prices', live.saveBook], ['The database', store.close]]) { try { work(); } catch (error) { log(`${what} at the end: ${error.message}`); } }
    },
    /** Day figures and price levels for one symbol. */
    async levels(key) {
      const quote = live.get(key), stats = isListed(key) ? (await history.days(key, { count: 300 }), history.statsOf(key)) : null;
      return {
        key, quote, about: symbols.get(key), range: board.range(key), pivots: stats?.ph ? pivots({ h: stats.ph, l: stats.pl, c: stats.pc }) : null,
        previous: stats ? { high: stats.ph, low: stats.pl, close: stats.pc, day: stats.day } : null, atr: stats?.atr ?? null, usualVolume: stats?.vol20 ?? null, high52: stats?.high52 ?? null, low52: stats?.low52 ?? null,
      };
    },
    /** NSE shares on your lists and in your portfolio. */
    ownShares: () => [...new Set([...listKeys(), ...portfolio.keys()])].map(symbols.get).filter(isShareRow),
    /** Index P/E against its own past. */
    indexValue() {
      return VALUE_INDICES.map(name => {
        const rows = store.all('SELECT day,close,pe,pb,dy FROM index_value WHERE name=? AND pe IS NOT NULL ORDER BY day', name), last = rows.at(-1);
        if (!last) return null;
        const values = rows.map(row => row.pe).sort((a, b) => a - b), cheaper = rows.filter(row => row.pe > last.pe).length / rows.length;
        return { name, key: symbols.indexByName(name)?.key ?? null, ...last, since: rows[0].day, days: rows.length, cheaper: rows.length > 20 ? cheaper * 100 : null, low: values[0], high: values.at(-1), middle: values[Math.floor(values.length / 2)] };
      }).filter(Boolean);
    },
    /** Everything the page of one share shows. Held figures come even when a source is down. */
    async company(key) {
      const share = symbols.get(key);
      if (!share?.isin || !/_EQ\|/.test(key)) throw Object.assign(new Error('Company figures exist for shares only'), { status: 400 });
      let problem = null;
      try { await history.days(key, { count: 1 }); } catch (error) { problem = error; }
      const paper = paperOf(share);
      problem = (await companies.load(share, paper ? { parts: [] } : {})) ?? problem;
      const figures = companies.count(share) ?? null, parts = companies.partsOf(share.isin), prices = companies.pricesOf(key), book_ = bookOf(parts.balance);
      const latest = prices.at(-1)?.c, now_ = (each, held) => (each > 0 && latest ? latest / each : held);
      const valued = figures ? { pe: valuedAt(prices, now_(figures.eps, figures.pe), parts.income?.net_profit, figures.earned), pb: valuedAt(prices, now_(figures.book, figures.pb), book_, Object.entries(book_).sort((a, b) => b[0] - a[0])[0]?.[1]) } : { pe: [], pb: [] };
      return { key, about: { symbol: share.symbol, name: share.name, isin: share.isin }, paper, hasToken: hasToken(), problem: problem?.message ?? null, figures, valued, ...parts, peers: (parts.peers ?? []).filter(peer => symbols.get(peer)) };
    },
    /** The newest quarterly results of your own shares, or of every share whose figures are held. */
    results(all = false) {
      const shares = all ? companies.withQuarters() : app.ownShares(), waiting = all ? [] : shares.filter(companies.isWaiting);
      if (hasToken()) for (const share of waiting) companies.load(share, { parts: ['quarters'], background: true, actions: false }).catch(error => log('Results: ' + error.message));
      return { rows: companies.results(shares).sort((a, b) => b.period - a.period || (b.newOn ?? 0) - (a.newOn ?? 0) || a.symbol.localeCompare(b.symbol)), shares: shares.length, waiting: waiting.length, ...(waiting.length && !hasToken() ? { token: false } : {}) };
    },
    sectors, brief, inUse,
    /** One issue with its lot, dates and, once it trades, its listing price. */
    async ipo(id) {
      const row = store.get('SELECT status,json FROM ipos WHERE id=?', id); if (!row) throw Object.assign(new Error('That issue is no longer listed'), { status: 404 });
      const held = issues.get(id); let more = held?.more ?? null, problem = null;
      if (!held || now() - held.at > 30 * MINUTE) { try { more = await upstox.ipo(id); issues.set(id, { at: now(), more }); } catch (error) { problem = error.message; } }
      return { ...JSON.parse(row.json), ...more, id, status: row.status, problem };
    },
    /** Dates that matter in the next weeks. */
    coming() {
      const today = clock.today(), last = addDays(today, 35), rows = [];
      for (let day = addDays(today, 1); day <= last; day = addDays(day, 1)) {
        if (weekday(day) !== 0 && weekday(day) !== 6 && !clock.isTradingDay(day)) rows.push({ day, text: `NSE closed${holidays.get(day) ? ': ' + holidays.get(day) : ''}` });
      }
      for (const [key, name] of [[NIFTY, 'NIFTY'], ['NSE_INDEX|Nifty Bank', 'Bank NIFTY']]) for (const expiry of symbols.expiries(key).slice(0, 2)) if (dayText(expiry) <= last) rows.push({ day: dayText(expiry), text: `${name} options expire` });
      for (const row of store.all("SELECT json FROM ipos WHERE status='open'")) { const issue = JSON.parse(row.json); const day = String(issue.bidding_end_date ?? '').slice(0, 10); if (day >= today && day <= last) rows.push({ day, text: `${issue.name ?? issue.symbol} IPO closes` }); }
      for (const event of companies.events(app.ownShares(), dayNumber(today), dayNumber(last))) rows.push({ day: dayText(event.day), text: `${event.symbol} ex-date: ${event.text}` });
      if (!clock.calendarKnown()) rows.unshift({ day: today, text: `The ${today.slice(0, 4)} holiday list is missing. Get the newest Market(Desktop), or add an Upstox token to load it` });
      return rows.sort((a, b) => a.day.localeCompare(b.day)).slice(0, 14);
    },
    backups: () => (fs.existsSync(paths.backups) ? fs.readdirSync(paths.backups).filter(name => /^market-b-[\w-]+\.sqlite$/.test(name)).map(name => ({ name, bytes: fs.statSync(path.join(paths.backups, name)).size, t: fs.statSync(path.join(paths.backups, name)).mtimeMs })).sort((a, b) => b.t - a.t) : []),
    restore(name) {
      if (!app.backups().some(item => item.name === name)) throw Object.assign(new Error('That backup no longer exists'), { status: 404 });
      store.restore(path.join(paths.backups, name));
      loadHolidays(); symbols.load(); history.forgetAll(); companies.reload(); fundBook.forget(); keepLists(); portfolio.changed(); alerts.load(); newsRow = lastNews();
    },
  };
  return app;
}
