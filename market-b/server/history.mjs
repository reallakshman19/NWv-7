/**
 * Price history: daily bars since 2000 for good, one-minute bars for 90 days.
 * Whatever is missing is fetched when a screen asks, and otherwise bit by bit in the background.
 */
import { METALS } from '../../src/market-s/data/metals.js';
import { addDays, dayNumber, dayText, HOURS, istDate, istInstant } from './clock.mjs';
import { dailyStats } from './calc/indicators.mjs';
import { lineStats } from './calc/line.mjs';
import { isListed } from './live.mjs';

const DECADES = [['2020-01-01', null], ['2010-01-01', '2019-12-31'], ['2000-01-01', '2009-12-31']];
const RETRY_AFTER = 6 * 3_600_000, REST_MS = 10 * 60_000;
export const FROM_NSE = 'From NSE, two years at most. The rest comes when Upstox answers';
export const MINUTE_DAYS = 90;

/** Joins one-minute bars into longer ones that start at 09:15, as Indian charts do. */
export function joinBars(rows, size) {
  if (size <= 1) return rows;
  const out = [];
  for (const row of rows) {
    const local = row.t + 330, open = Math.floor(local / 1440) * 1440 + HOURS.open;
    const t = open + Math.floor((local - open) / size) * size - 330;
    const bar = out.at(-1);
    if (bar?.t === t) { bar.h = Math.max(bar.h, row.h); bar.l = Math.min(bar.l, row.l); bar.c = row.c; bar.v += row.v ?? 0; bar.oi = row.oi; }
    else out.push({ ...row, t, v: row.v ?? 0 });
  }
  return out;
}

export function createHistory({ store, upstox, clock, book, symbols, second = null, isMine = () => false, log = () => {} }) {
  const flights = new Map(), stats = new Map();
  /** Who brought daily prices last, and why the first one did not. */
  let from_ = { source: 'upstox', problem: null };
  const cover = (key, kind) => store.get('SELECT * FROM coverage WHERE key=? AND kind=?', key, kind);
  const setCover = (key, kind, { first, last, complete = 0, error = null }) =>
    store.run('INSERT OR REPLACE INTO coverage VALUES (?,?,?,?,?,?,?)', key, kind, first ?? null, last ?? null, complete ? 1 : 0, clock.now(), error);
  const once = (id, work) => { if (!flights.has(id)) flights.set(id, work().finally(() => flights.delete(id))); return flights.get(id); };

  /** The source adds a day to its history overnight. Until then the day comes from its same-day address. */
  async function newestDay(key, last, background) {
    const target = dayNumber(clock.latestClose());
    if (last >= target) return last;
    const row = await upstox.today(key, background);
    if (row?.[0] !== target) return last;
    store.putDays(key, [row]);
    return target;
  }
  /** Newest first, and only as far back as the share existed. */
  async function fetchAll(key, background, fresh = false) {
    let first = null, last = null;
    const today = clock.today();
    for (const [from, to] of DECADES) {
      const rows = await upstox.days(key, from, to ?? today, background);
      if (rows.length) {
        // What is held goes only once something better is here.
        if (fresh && !last) store.run('DELETE FROM candles_day WHERE key=?', key);
        store.putDays(key, rows);
        first = rows[0][0]; last ??= rows.at(-1)[0];
      }
      if (!rows.length || dayText(rows[0][0]) > addDays(from, 45)) break;
    }
    last = (await newestDay(key, last, background)) ?? null;
    setCover(key, 'day', { first: first ?? last, last, complete: 1, error: last ? null : 'No prices at this source' });
    stats.delete(key);
    return last;
  }
  const fillDays = (key, options) => once('day|' + key, () => askDays(key, options));
  async function askDays(key, { background = true, whole = false } = {}) {
    const own = cover(key, 'day');
    try {
      if (!own?.complete || whole) { const last = await fetchAll(key, background, whole); from_ = { source: 'upstox', problem: null }; return last; }
      const target = dayNumber(clock.latestClose());
      if (own.last >= target) return own.last;
      const rows = await upstox.days(key, addDays(dayText(own.last ?? target), -12), clock.latestClose(), background);
      from_ = { source: 'upstox', problem: null };
      // A split or bonus changes every older price at the source. The overlap shows it.
      const held = new Map(store.days(key, 30).map(row => [row.day, row.c]));
      if (rows.some(row => held.has(row[0]) && Math.abs(held.get(row[0]) / row[4] - 1) > 0.02)) return await fetchAll(key, background, true);
      store.putDays(key, rows);
      const last = (await newestDay(key, Math.max(own.last ?? 0, rows.at(-1)?.[0] ?? 0), background)) || null;
      setCover(key, 'day', { first: own.first ?? last, last, complete: 1 });
      stats.delete(key);
      return last;
    } catch (error) {
      // The whole market in the background waits for Upstox. What you look at or follow doesn't.
      if (second && error.status !== 400 && (!background || isMine(key))) {
        try { const last = await fromSecond(key, own); if (last) { from_ = { source: 'nse', problem: error.message }; return last; } } catch (other) { log(`${key}: the second price history failed too: ${other.message}`); }
      }
      if (error.status !== 400) from_ = { source: 'held', problem: error.message };
      setCover(key, 'day', { first: own?.first, last: own?.last, complete: own?.complete, error: error.message.slice(0, 160) });
      throw error;
    }
  }
  /** Adds what NSE has to what is held. Older prices are never thrown away: after a split they are brought to the new scale. */
  async function fromSecond(key, own) {
    const held = store.days(key, 30), rows = await second(key, held.length ? addDays(dayText(held.at(-1).day), -12) : null);
    if (!rows.length) return null;
    const closes = new Map(rows.map(row => [row[0], row[4]])), shared = held.filter(row => closes.has(row.day)).at(-1), factor = shared ? closes.get(shared.day) / shared.c : 1, moved = Math.abs(factor - 1) > 0.02;
    if (moved) store.run('UPDATE candles_day SET o=o*?1,h=h*?1,l=l*?1,c=c*?1,v=v/?1 WHERE key=?2', factor, key);
    store.putDays(key, moved || !held.length ? rows : rows.filter(row => row[0] > held.at(-1).day));
    const { first, last } = store.get('SELECT MIN(day) AS first, MAX(day) AS last FROM candles_day WHERE key=?', key), whole = Boolean(own?.complete) && !moved && Boolean(shared);
    setCover(key, 'day', { first, last, complete: whole, error: whole ? null : FROM_NSE });
    stats.delete(key);
    return last;
  }

  /** One-minute bars, kept as one unbroken stretch of days. A day counts as held only when its bars arrived. */
  const fillMinutes = (key, days, { background = false } = {}) => once(`min|${key}|${days}`, async () => {
    const own = cover(key, 'min'), session = clock.latestSession(), before = clock.previousTradingDay(session);
    const from = addDays(clock.today(), -days), oldest = from < '2022-01-03' ? '2022-01-03' : from;
    const recent = own && clock.now() - own.tried < 10 * 60_000;
    const wanted = [];
    if (!own?.first) { if (!recent) wanted.push([oldest, before]); }
    else {
      if (dayText(own.first) > addDays(oldest, 4)) wanted.push([oldest, addDays(dayText(own.first), -1)]);
      if (dayText(own.last) < before && !recent) wanted.push([addDays(dayText(own.last), 1), before]);
    }
    let last = own?.last ?? null, arrived = Boolean(own?.first);
    for (const [start, end] of wanted) {
      for (let to = end; to >= start; to = addDays(to, -28)) {
        const begin = addDays(to, -27) < start ? start : addDays(to, -27);
        const rows = await upstox.minutes(key, begin, to, 1, background);
        if (!rows.length) continue;
        store.putMinutes(key, rows);
        arrived = true;
        last = Math.max(last ?? 0, dayNumber(istDate(rows.at(-1)[0] * 60_000)));
      }
    }
    // The newest day comes from another address, again and again until it is over and complete.
    if (!last || dayText(last) < session) {
      let rows = await upstox.todayMinutes(key, 1, background);
      // That address is empty from midnight. The day then moves to the history, some hours later.
      if (!rows.length && clock.today() > session) rows = await upstox.minutes(key, session, session, 1, background);
      store.putMinutes(key, rows);
      if (rows.length && clock.latestClose() === session && istDate(rows.at(-1)[0] * 60_000) === session) { last = dayNumber(session); arrived = true; }
    }
    if (wanted.length || last !== own?.last) setCover(key, 'min', { first: arrived ? Math.min(own?.first ?? Infinity, dayNumber(oldest)) : null, last: last ?? (arrived ? dayNumber(before) : null), complete: 1 });
  });

  // ---- what is not on an exchange ----
  function ownDays(key) {
    const [kind, name] = key.split('|');
    if (kind === 'FX') {
      const [base, quote] = name.split('/');
      const of = code => (code === 'USD' ? null : new Map(store.series('usd:' + code).map(row => [row.day, row.value])));
      const from = of(base), to = of(quote);
      const days = [...(to ?? from).keys()].filter(day => !from || from.has(day)).sort((a, b) => a - b);
      return days.map(day => ({ day, c: (to ? to.get(day) : 1) / (from ? from.get(day) : 1) }));
    }
    if (kind === 'METAL') {
      // The daily rates file gives ounces for a dollar. Prices seen by this program replace it day by day.
      const metal = METALS[name], rupee = new Map(store.series('usd:INR').map(row => [row.day, row.value]));
      const usd = new Map([...store.series('usd:' + name).map(row => [row.day, 1 / row.value]), ...store.series('metal:' + name).map(row => [row.day, row.value])]);
      let rate = null;
      return [...usd].sort((a, b) => a[0] - b[0]).map(([day, value]) => { rate = rupee.get(day) ?? rate; return rate ? { day, c: value / metal.quoted * metal.per * rate } : null; }).filter(Boolean);
    }
    if (kind === 'COIN') return store.series('coin:' + name).map(row => ({ day: row.day, c: row.value }));
    if (kind === 'FUND') return store.all('SELECT day, nav AS c FROM navs WHERE code=? ORDER BY day', Number(name));
    return store.snaps('daily', key, 0).map(row => ({ day: row.day, c: row.value }));
  }

  /** Daily bars with today's unfinished bar at the end. */
  async function days(key, { count = 100_000, fetch = true } = {}) {
    if (!isListed(key)) return ownDays(key).slice(-count);
    const own = cover(key, 'day'), target = dayNumber(clock.latestClose());
    const rested = !own || clock.now() - own.tried > REST_MS, current = own?.last >= target;
    let problem = null;
    // Two years from NSE are looked at again once Upstox may be back, not at every click.
    if (fetch && ((!own?.complete && !(current && !rested)) || (!current && rested))) { try { await fillDays(key, { background: false }); } catch (error) { problem = error; } }
    const rows = store.days(key, count);
    if (!rows.length && problem) throw problem;
    const quote = book.get(key), session = dayNumber(clock.latestSession());
    if (quote?.ltp && quote.t && dayNumber(istDate(quote.t)) === session && (rows.at(-1)?.day ?? 0) < session) {
      rows.push({ day: session, o: quote.o ?? quote.ltp, h: quote.h ?? quote.ltp, l: quote.l ?? quote.ltp, c: quote.ltp, v: quote.v ?? 0, oi: quote.oi ?? 0, open: true });
    }
    return rows;
  }
  async function minutes(key, { size = 1, count = 1 } = {}) {
    if (!isListed(key)) return [];
    const span = Math.min(MINUTE_DAYS, Math.max(1, count));
    // `count` is in trading days. Weekends and holidays need more calendar days.
    const calendar = Math.ceil(span * 7 / 5) + 3;
    let problem = null;
    try { await fillMinutes(key, calendar); } catch (error) { problem = error; }
    let day = clock.latestSession();
    for (let back = 1; back < span; back += 1) day = clock.previousTradingDay(day);
    const rows = store.minutes(key, istInstant(day, 0) / 60_000);
    if (!rows.length && problem) throw problem;
    return joinBars(rows, Math.min(240, Math.max(1, size)));
  }

  // ---- figures from the past, for scans ----
  let statsDay = 0;
  /** Pairs, metals, coins and funds have one price a day. Their newest day is part of the line. */
  const ownStats = new Map();
  function lineOf(key) {
    if (!ownStats.has(key) || clock.now() - ownStats.get(key).at > 20 * 60_000) ownStats.set(key, { at: clock.now(), value: lineStats(ownDays(key)) });
    return ownStats.get(key).value;
  }
  /** Up to the day before the newest session, which is the day the live prices are compared with. */
  function statsOf(key) {
    if (!isListed(key)) return lineOf(key);
    const session = dayNumber(clock.latestSession());
    if (statsDay !== session) { stats.clear(); statsDay = session; }
    if (!stats.has(key)) stats.set(key, dailyStats(store.days(key, 1_300).filter(row => row.day < session)));
    return stats.get(key);
  }
  /** Reads a few shares at a time, so prices keep flowing meanwhile. */
  async function warm(keys) {
    let done = 0;
    for (const key of keys) {
      if (!stats.has(key) || statsDay !== dayNumber(clock.latestSession())) { statsOf(key); done += 1; if (done % 20 === 0) await new Promise(resolve => setImmediate(resolve)); }
    }
    return done;
  }

  // ---- background ----
  let running = false, stopped = true;
  function queue(order) {
    const target = dayNumber(clock.latestClose()), now = clock.now();
    const held = new Map(store.all("SELECT key,last,complete,tried,error FROM coverage WHERE kind='day'").map(row => [row.key, row]));
    return order.filter(key => {
      const own = held.get(key);
      return !own || ((!own.complete || !(own.last >= target)) && (now - own.tried > RETRY_AFTER || (!own.complete && !own.error)));
    });
  }
  const backlog = { total: 0, left: 0, since: null };
  async function fillInBackground(orderOf) {
    if (running) return;
    running = true; stopped = false;
    try {
      const list = queue(orderOf());
      backlog.total = list.length; backlog.left = list.length; backlog.since = clock.now();
      let failures = 0;
      const worker = async () => {
        while (list.length && !stopped && failures < 12) {
          const key = list.shift();
          try { await fillDays(key); failures = 0; }
          catch (error) { if (error.code === 'network' || error.code === 'timeout') failures += 1; }
          backlog.left = list.length;
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));
      if (failures >= 12) log('History paused: the source did not answer');
    } finally { running = false; }
  }

  return {
    days, minutes, fillDays, fillMinutes, statsOf, warm, fillInBackground,
    stopBackground() { stopped = true; },
    forget: key => { stats.delete(key); ownStats.delete(key); }, forgetAll: () => { stats.clear(); ownStats.clear(); },
    backlog: () => ({ ...backlog, running }), from: () => from_,
    /** The day's bar from the final prices, so 3,000 shares need no request each. */
    closeDay(date, quotes) {
      const day = dayNumber(date), before = dayNumber(clock.previousTradingDay(date));
      const held = new Map(store.all("SELECT key,first,last FROM coverage WHERE kind='day' AND complete=1").map(row => [row.key, row]));
      let written = 0;
      store.together(() => {
        for (const quote of quotes) {
          const own = held.get(quote.key);
          if (!own || own.last !== before || !(quote.o > 0) || !(quote.ltp > 0)) continue;
          // The close before must be the one held. If not, a split or bonus took effect: fetch it all again.
          const last = store.get('SELECT c FROM candles_day WHERE key=? AND day=?', quote.key, before);
          if (!last || !quote.prev || Math.abs(last.c / quote.prev - 1) > 0.02) { setCover(quote.key, 'day', { first: own.first, last: own.last, complete: 0 }); continue; }
          store.putDays(quote.key, [[day, quote.o, quote.h, quote.l, quote.ltp, quote.v ?? 0, quote.oi ?? 0]]);
          setCover(quote.key, 'day', { first: own.first, last: day, complete: 1 });
          stats.delete(quote.key); written += 1;
        }
      });
      return written;
    },
    gaps(limit = 200) {
      const target = dayNumber(clock.latestClose());
      const rows = store.all("SELECT key,kind,first,last,complete,tried,error FROM coverage WHERE kind='day' AND (complete=0 OR last<? OR last IS NULL) ORDER BY tried DESC LIMIT ?", target, limit);
      return rows.map(row => ({ ...row, symbol: symbols.get(row.key)?.symbol ?? row.key }));
    },
    coverage: key => ({ day: cover(key, 'day') ?? null, minute: cover(key, 'min') ?? null }),
    totals: () => store.get("SELECT COUNT(*) AS held, SUM(complete) AS complete, MIN(first) AS first FROM coverage WHERE kind='day' AND last IS NOT NULL"),
  };
}
