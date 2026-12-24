/**
 * The latest figures for every NSE share, index and future, once a minute while NSE trades.
 * With a token they come from Upstox. Without one, shares and indices come from NSE's own feed, a few minutes late,
 * and the rest of what you follow (SENSEX, shares only on BSE) from price bars that need no token.
 */
import { clockTime, dayNumber, dayText, HOURS, istDate, istInstant } from './clock.mjs';
import { isListed } from './live.mjs';

const FIRST_QUARTER = clockTime('09:30'), MOST_OTHERS = 80;

export function createBoard({ clock, store, live, symbols, upstox, nse, history, tokens, log = () => {} }) {
  let firstRange = { day: 0, rows: new Map() };
  let pulling = null, pulledAt = null, source = null;

  function loadRange() {
    const day = dayNumber(clock.latestSession());
    if (firstRange.day !== day) firstRange = { day, rows: new Map(store.snaps('first15', 'all', day, day).flatMap(row => row.rows ?? [])) };
    return firstRange.rows;
  }
  /** At 09:30 the day's high and low so far are the opening range. */
  function noteRange(quotes) {
    const session = clock.session(), at = clock.minutes(), rows = loadRange();
    if (session.phase !== 'open' || at < FIRST_QUARTER || at > FIRST_QUARTER + 2 || rows.size > 100) return;
    for (const quote of quotes) if (quote.h > 0 && quote.l > 0) rows.set(quote.key, { h: quote.h, l: quote.l });
    keepRange();
  }
  const keepRange = () => { try { store.snap('first15', 'all', firstRange.day, { rows: [...firstRange.rows] }); } catch (error) { log('The opening range was not kept: ' + error.message); } };
  /** Started after 09:30: ask for the first 15-minute bar of the most traded shares. */
  async function fillRange() {
    const rows = loadRange();
    if (rows.size > 100 || clock.latestSession() !== clock.today() || clock.minutes() < FIRST_QUARTER + 3) return 0;
    for (const key of symbols.withFutures()) {
      try { const [first] = await upstox.todayMinutes(key, 15, true); if (first) rows.set(key, { h: first[2], l: first[3] }); } catch { /* that share simply has no opening range today */ }
    }
    if (rows.size) keepRange();
    return rows.size;
  }

  async function fromUpstox() {
    const keys = [...symbols.shares(), ...symbols.indices(), ...symbols.futures().filter(row => row.segment !== 'BSE_FO')].map(row => row.key);
    const quotes = await upstox.quotes(keys, true);
    for (const quote of quotes) live.put(quote.key, live.followed(quote.key) ? quote : { ...quote, depth: undefined }, 'board');
    return quotes;
  }
  const nseTime = text => { const time = Date.parse(String(text).replace(' ', 'T') + '+05:30'); return Number.isFinite(time) ? time : null; };
  /** This takes about a minute, so indices and your own shares come first and every part is shown as it comes. */
  async function fromNse() {
    const quotes = [], keep = quote => { quotes.push(quote); live.put(quote.key, quote, 'nse'); };
    const indices = await nse.liveIndices();
    for (const row of indices.rows) {
      const index = symbols.indexByName(row.indexName);
      const time = /^(\d{2})-(\w{3})-(\d{4}) (\d{2}:\d{2})/.exec(row.timeVal ?? '');
      if (index && row.last > 0) keep({ key: index.key, ltp: row.last, prev: row.previousClose || null, o: row.open || null, h: row.high || null, l: row.low || null, t: time ? Date.parse(`${time[1]} ${time[2]} ${time[3]} ${time[4]} GMT+0530`) : null });
    }
    await nse.board(rows => {
      for (const row of rows) {
        const share = symbols.bySymbol(row.symbol);
        if (share && row.lastTradedPrice > 0) keep({
          key: share.key, ltp: row.lastTradedPrice, prev: row.preClosePrice || null, o: row.openPrice || null, h: row.highPrice || null, l: row.lowPrice || null, v: row.volume,
          atp: row.volume > 0 && row.value > 0 ? row.value * 1e7 / row.volume : null, yh: row.fiftyTwoWeekHigh || null, yl: row.fiftyTwoWeekLow || null, t: nseTime(row.latestTimestamp),
        });
      }
    }, [...live.keptKeys()].map(key => symbols.get(key)?.symbol).filter(symbol => symbols.bySymbol(symbol)));
    return quotes;
  }
  /** What you follow and NSE's feed doesn't have. Before the day's first bar it is the last close. */
  async function fromBars(known) {
    const others = [...live.keptKeys()].filter(key => isListed(key) && !known.has(key)).slice(0, MOST_OTHERS), quotes = [];
    const one = async key => {
      if (!store.days(key, 1).length) await history.fillDays(key);
      const bars = await upstox.todayMinutes(key, 1, true), days = store.days(key, 3), today = bars.length ? dayNumber(istDate(bars[0][0] * 60_000)) : null;
      if (!today) { const [before, last] = days.slice(-2).length === 2 ? days.slice(-2) : [null, days.at(-1)]; if (last) live.put(key, { key, ltp: last.c, prev: before?.c ?? null, o: last.o, h: last.h, l: last.l, v: last.v, t: istInstant(dayText(last.day), HOURS.close) }, 'bars'); return; }
      const quote = { key, ltp: bars.at(-1)[4], prev: days.filter(row => row.day < today).at(-1)?.c ?? null, o: bars[0][1], h: Math.max(...bars.map(bar => bar[2])), l: Math.min(...bars.map(bar => bar[3])), v: bars.reduce((sum, bar) => sum + bar[5], 0), t: (bars.at(-1)[0] + 1) * 60_000 };
      quotes.push(quote); live.put(key, quote, 'bars');
    };
    await Promise.all(others.map(key => one(key).catch(() => { /* that one simply has no price without a token */ })));
    return quotes;
  }
  function pull() {
    pulling ??= (async () => {
      const withToken = Boolean(tokens.read());
      let quotes = await (withToken ? fromUpstox() : fromNse());
      if (!withToken) quotes = [...quotes, ...await fromBars(new Set(quotes.map(quote => quote.key)))];
      source = withToken ? 'Upstox' : 'NSE feed, a few minutes late';
      pulledAt = clock.now();
      noteRange(quotes);
      return quotes;
    })().finally(() => { pulling = null; });
    return pulling;
  }

  return {
    pull, fillRange,
    range: key => loadRange().get(key) ?? null,
    info: () => ({ at: pulledAt, source }),
    /** How many minutes of today's trading are behind us, for the volume pace. */
    elapsed() { const session = clock.session(); return session.phase === 'open' ? clock.minutes() - HOURS.open : HOURS.close - HOURS.open; },
    breadth() {
      const day = dayNumber(clock.latestSession());
      let up = 0, down = 0, same = 0, highs = 0, lows = 0;
      for (const share of symbols.shares()) {
        const quote = live.get(share.key);
        if (!quote?.prev || !quote.ltp || !quote.t || dayNumber(istDate(quote.t)) !== day) continue;
        if (quote.ltp > quote.prev) up += 1; else if (quote.ltp < quote.prev) down += 1; else same += 1;
        const past = history.statsOf(share.key);
        const top = past?.high52 ?? quote.yh, bottom = past?.low52 ?? quote.yl;
        if (top && quote.h >= top) highs += 1;
        if (bottom && quote.l <= bottom) lows += 1;
      }
      return { day, up, down, same, highs, lows, at: pulledAt, source };
    },
    /** After 15:45: the day's bar for every share, index and future. */
    async closeDay() {
      const date = clock.latestClose(), quotes = await pull();
      const session = dayNumber(date);
      const fresh = quotes.filter(quote => quote.t && dayNumber(istDate(quote.t)) === session);
      const written = history.closeDay(date, fresh);
      live.saveBook();
      log(`Closing bars for ${date}: ${written}`);
      return `${written.toLocaleString('en-IN')} closing bars`;
    },
  };
}
