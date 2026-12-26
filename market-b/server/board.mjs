/**
 * The latest figures for every NSE share, index and future, once a minute while NSE trades. In this order:
 *   upstox  everything, with your token
 *   nse     shares, indices, gold bonds and trusts from NSE's own service, a few minutes late, without any account
 *   bars    what you follow and the main indices, from price bars that need no token
 *   kept    the last prices, with their time
 * A step that fails hands over to the next one, and the first one is asked again every time.
 */
import { clockTime, dayNumber, dayText, HOURS, istDate, istInstant } from './clock.mjs';
import { isListed } from './live.mjs';
import { isShareRow, paperOf } from './symbols.mjs';

const FIRST_QUARTER = clockTime('09:30'), MOST_OTHERS = 80, MOST_PAPERS = 25, SLOW_PART_MS = 10 * 60_000;
export const STEPS = Object.freeze({
  upstox: 'Upstox', nse: 'NSE\'s own service, a few minutes late', bars: 'Price bars, only for what you follow', kept: 'Nobody answers. The last prices stay',
});

export function createBoard({ clock, store, live, symbols, upstox, nse, history, tokens, extras = () => [], log = () => {} }) {
  let firstRange = { day: 0, rows: new Map() };
  let pulling = null, pulledAt = null, source = null, step = null, problem = null, misses = 0, slowAt = 0;

  function loadRange() {
    const day = dayNumber(clock.latestSession());
    if (firstRange.day !== day) firstRange = { day, rows: new Map(store.snaps('first15', 'all', day, day).flatMap(row => row.rows ?? [])) };
    return firstRange.rows;
  }
  /** At 09:30 the day's high and low so far are the opening range. */
  function noteRange(quotes) {
    const session = clock.session(), at = clock.minutes(), rows = loadRange();
    if (session.phase !== 'open' || at < FIRST_QUARTER || at > FIRST_QUARTER + 2 || rows.size > 100) return;
    for (const quote of quotes) if (quote.h > 0 && quote.l > 0 && quote.t && dayNumber(istDate(quote.t)) === firstRange.day) rows.set(quote.key, { h: quote.h, l: quote.l });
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
    const keys = new Set([...symbols.shares(), ...symbols.trusts(), ...symbols.indices(), ...symbols.futures().filter(row => row.segment !== 'BSE_FO')].map(row => row.key));
    for (const key of live.keptKeys()) if (paperOf(symbols.get(key))) keys.add(key);
    const quotes = await upstox.quotes([...keys], true);
    if (!quotes.length) throw new Error('Upstox sent no prices');
    for (const quote of quotes) live.put(quote.key, live.followed(quote.key) ? quote : { ...quote, depth: undefined }, 'board');
    return quotes;
  }
  const nseTime = text => { const time = Date.parse(String(text).replace(' ', 'T') + '+05:30'); return Number.isFinite(time) ? time : null; };
  const nseQuote = (key, row) => ({
    key, ltp: row.lastTradedPrice, prev: row.preClosePrice || null, o: row.openPrice || null, h: row.highPrice || null, l: row.lowPrice || null, v: row.volume,
    atp: row.volume > 0 && row.value > 0 ? row.value * 1e7 / row.volume : null, yh: row.fiftyTwoWeekHigh || null, yl: row.fiftyTwoWeekLow || null, t: nseTime(row.latestTimestamp),
  });
  /** This takes a minute or two, so indices and your own shares come first, every part is shown as it comes, and one that fails doesn't stop the others. */
  async function fromNse() {
    const quotes = [], keep = quote => { quotes.push(quote); live.put(quote.key, quote, 'nse'); }, failed = [];
    const take = rows => { for (const row of rows) { const found = symbols.bySymbol(row.symbol); if (found && row.lastTradedPrice > 0) keep(nseQuote(found.key, row)); } };
    const part = async work => { try { await work(); } catch (error) { failed.push(error); } };
    const own = [...live.keptKeys()].map(key => symbols.get(key)).filter(row => row?.segment === 'NSE_EQ');
    await part(async () => {
      for (const row of (await nse.liveIndices()).rows) {
        const index = symbols.indexByName(row.indexName);
        const time = /^(\d{2})-(\w{3})-(\d{4}) (\d{2}:\d{2})/.exec(row.timeVal ?? '');
        if (index && row.last > 0) keep({ key: index.key, ltp: row.last, prev: row.previousClose || null, o: row.open || null, h: row.high || null, l: row.low || null, t: time ? Date.parse(`${time[1]} ${time[2]} ${time[3]} ${time[4]} GMT+0530`) : null });
      }
    });
    await part(() => nse.board(take, own.filter(isShareRow).map(row => row.symbol), failed.length ? 0 : 2));
    // The service itself is down, so its other parts won't answer either.
    if (failed.length && !quotes.length) throw failed[0];
    const papers = own.filter(paperOf), single = async row => { try { const found = await nse.quote(row.symbol); if (found) take([found]); } catch (error) { if (error.code !== 'empty') throw error; } };
    await part(async () => { for (const row of papers.filter(row => row.type !== 'GB').slice(0, MOST_PAPERS)) await single(row); });
    if (papers.some(row => row.type === 'GB')) await part(async () => take(await nse.goldBonds()));
    // Small firms, gold bonds and trusts trade little, so every ten minutes is enough.
    if (clock.now() - slowAt >= SLOW_PART_MS || clock.session().phase === 'closed') {
      const before = failed.length, small = symbols.shares().filter(row => ['SM', 'ST'].includes(row.type)), done = new Set(quotes.map(quote => quote.key));
      if (small.length) await part(() => nse.small(take, [...new Set(small.map(row => row.symbol[0]))].sort()));
      const trusts = symbols.trusts();
      if (trusts.some(row => row.type === 'GB') && !papers.some(row => row.type === 'GB')) await part(async () => take(await nse.goldBonds()));
      await part(async () => { for (const row of trusts) if (row.type !== 'GB' && !done.has(row.key)) await single(row); });
      if (failed.length === before) slowAt = clock.now();
    }
    if (failed.length) log(`NSE left out ${failed.length} ${failed.length === 1 ? 'part' : 'parts'}: ${failed[0].message}`);
    return quotes;
  }
  /** Prices from bars that need no token. Before the day's first bar it is the last close. */
  async function fromBars(keys) {
    const others = [...new Set(keys)].filter(isListed).slice(0, MOST_OTHERS), quotes = [], failed = [];
    const one = async key => {
      if (!store.days(key, 1).length) await history.fillDays(key);
      const bars = await upstox.todayMinutes(key, 1, true), days = store.days(key, 3), today = bars.length ? dayNumber(istDate(bars[0][0] * 60_000)) : null;
      if (!today) {
        const [before, last] = days.slice(-2).length === 2 ? days.slice(-2) : [null, days.at(-1)]; if (!last) return;
        const quote = { key, ltp: last.c, prev: before?.c ?? null, o: last.o, h: last.h, l: last.l, v: last.v, t: istInstant(dayText(last.day), HOURS.close) }; quotes.push(quote); live.put(key, quote, 'bars'); return;
      }
      const quote = { key, ltp: bars.at(-1)[4], prev: days.filter(row => row.day < today).at(-1)?.c ?? null, o: bars[0][1], h: Math.max(...bars.map(bar => bar[2])), l: Math.min(...bars.map(bar => bar[3])), v: bars.reduce((sum, bar) => sum + bar[5], 0), t: (bars.at(-1)[0] + 1) * 60_000 };
      quotes.push(quote); live.put(key, quote, 'bars');
    };
    // One symbol without a price is that symbol's own trouble. Nothing for any of them means the source is down.
    await Promise.all(others.map(key => one(key).catch(error => { failed.push(error); })));
    if (failed.length && failed.length === others.length) throw failed[0];
    return quotes;
  }
  async function askInTurn() {
    const problems = []; let quotes = [], used = null;
    if (tokens.read()) {
      try { quotes = await fromUpstox(); used = 'upstox'; misses = 0; }
      catch (error) {
        // One missed minute is no reason to leave Upstox. The second one is, and so is a token it refuses.
        misses += 1;
        if (tokens.read() && misses < 2 && pulledAt) throw error;
        problems.push(error); log('Upstox is left out for now: ' + error.message);
      }
    }
    if (!used) {
      try { quotes = await fromNse(); if (quotes.length) used = 'nse'; } catch (error) { problems.push(error); }
      const known = new Set(quotes.map(quote => quote.key));
      // What you follow and NSE doesn't have. If NSE has nothing at all, the industries too.
      try { const rest = await fromBars([...live.keptKeys(), ...(used ? [] : extras())].filter(key => !known.has(key))); if (rest.length) { quotes = [...quotes, ...rest]; used ??= 'bars'; } } catch (error) { if (!used) problems.push(error); }
    }
    problem = problems[0]?.message ?? null;
    if (!used) { step = 'kept'; throw problems[0] ?? new Error('No source has a price yet'); }
    step = used; source = STEPS[used]; pulledAt = clock.now();
    noteRange(quotes);
    return quotes;
  }
  /** Something you just added gets its price at once, also on a weekend when nothing else is asked. */
  const tried = new Map();
  async function fillNew() {
    const without = keys => keys.filter(key => !live.get(key)?.ltp), keys = without([...live.keptKeys()]).filter(key => isListed(key) && symbols.get(key) && !(clock.now() - tried.get(key) < SLOW_PART_MS)).slice(0, 40);
    if (!keys.length || pulling) return 0;
    for (const key of keys) tried.set(key, clock.now());
    if (tokens.read()) { try { for (const quote of await upstox.quotes(keys, true)) live.put(quote.key, quote, 'board'); } catch (error) { log('New symbols, Upstox: ' + error.message); } }
    for (const key of without(keys)) { const row = symbols.get(key); if (paperOf(row)) { try { const found = await nse.quote(row.symbol); if (found?.lastTradedPrice > 0) live.put(key, nseQuote(key, found), 'nse'); } catch (error) { log(`${row.symbol}: ${error.message}`); } } }
    await fromBars(without(keys)).catch(error => log('New symbols: ' + error.message));
    return keys.length - without(keys).length;
  }
  const pull = () => { pulling ??= askInTurn().finally(() => { pulling = null; }); return pulling; };

  return {
    pull, fillNew, fillRange,
    range: key => loadRange().get(key) ?? null,
    /** `step` says who answered last, `problem` why the one before it did not. */
    info: () => ({ at: pulledAt, source, step, problem, says: step ? STEPS[step] : null }),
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
