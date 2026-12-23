/**
 * Would a scan have made money? The rule is asked at each day's close, with only what was known by then.
 * The purchase is at the next day's open. The sale is after so many days, or earlier at a stop or a target.
 * The figures come from the same field list as the live scan, so a rule means the same here and there.
 */
import { compile } from './formula.mjs';
import { FIELDS, readerOf } from './fields.mjs';
import { atr, DAYS_A_YEAR as YEAR, ema, sma } from './indicators.mjs';

const TODAY_ONLY = new Set(['VWAP', 'FROM_VWAP', 'OR_HIGH', 'OR_LOW', 'UPPER_LIMIT', 'LOWER_LIMIT', 'BUYERS', 'OI', 'OI_CHANGE', 'SECTOR']);
/** Fields whose past is not held. Company figures are known as they are today, and nobody knew them then. */
export const untestable = fields => fields.filter(name => TODAY_ONLY.has(name) || FIELDS.get(name)?.group === 'Company');
export const RUPEES = 100_000;
const SESSION = 375, JUMP = 0.45;

/** The highest or lowest of the last `length` values at every place. */
function edge(values, length, better) {
  const out = new Array(values.length), line = []; let head = 0;
  for (let at = 0; at < values.length; at += 1) {
    while (line.length > head && !better(values[line.at(-1)], values[at])) line.pop();
    line.push(at);
    if (line[head] <= at - length) head += 1;
    out[at] = values[line[head]];
  }
  return out;
}
/** One share's past, seen from the close of any day. Each line is worked out once, and only when a rule asks for it. */
export function pastOf(bars) {
  const held = {}, closes = bars.map(bar => bar.c), day = { at: 0 };
  const lines = {
    sma20: () => sma(closes, 20), sma50: () => sma(closes, 50), sma200: () => sma(closes, 200), ema9: () => ema(closes, 9), ema20: () => ema(closes, 20), ema50: () => ema(closes, 50),
    atr: () => atr(bars), vol20: () => sma(bars.map(bar => bar.v ?? 0), 20), pc: () => closes, ph: () => bars.map(bar => bar.h), pl: () => bars.map(bar => bar.l),
    high20: () => edge(bars.map(bar => bar.h ?? bar.c), 20, (a, b) => a > b), low20: () => edge(bars.map(bar => bar.l ?? bar.c), 20, (a, b) => a < b),
    high52: () => edge(bars.map(bar => bar.h ?? bar.c), YEAR, (a, b) => a > b), low52: () => edge(bars.map(bar => bar.l ?? bar.c), YEAR, (a, b) => a < b),
  };
  const s = {}, q = {}, add = (into, name, get) => Object.defineProperty(into, name, { get, enumerable: true });
  // Averages end the day before, as they do in the live scan.
  for (const [name, make] of Object.entries(lines)) add(s, name, () => (held[name] ??= make())[day.at - 1] ?? null);
  const move = (back, years = 0) => { const from = day.at - 1 - back; if (from < 0 || !(closes[from] > 0)) return null; const gain = closes[day.at - 1] / closes[from]; return years ? gain ** (1 / years) - 1 : gain - 1; };
  for (const [name, back] of [['week', 5], ['month', 21], ['month3', 62], ['month6', 124], ['year', YEAR]]) add(s, name, () => move(back));
  add(s, 'year3', () => move(YEAR * 3, 3)); add(s, 'year5', () => move(YEAR * 5, 5));
  add(s, 'closes', () => closes.slice(Math.max(0, day.at - 60), day.at));
  for (const [name, own] of [['ltp', 'c'], ['o', 'o'], ['h', 'h'], ['l', 'l'], ['v', 'v']]) add(q, name, () => bars[day.at][own]);
  add(q, 'prev', () => closes[day.at - 1]);
  return { item: { q, s, i: null, f: null, or: null, elapsed: SESSION }, look(at) { day.at = at; } };
}

/** Why nobody could buy after the signal of day `at`, or null. */
function refusal(bars, at) {
  const first = bars[at + 1];
  if (!first) return 'waiting';
  // A jump like that is nearly always a split or demerger the source has not worked into its prices.
  if (Math.abs(bars[at].c / bars[at - 1].c - 1) > JUMP) return 'jump';
  // One price all day means it was locked at its limit, or hardly traded. Nobody could count on buying it.
  return !(first.o > 0) || !(first.v > 0) || first.h === first.l ? 'locked' : null;
}
/** What happened to a purchase after the signal of day `at`. A string says why there was none. A share without prices since `newest` no longer trades. */
export function follow(bars, at, { hold, stop = 0, target = 0 }, newest = 0) {
  const first = bars[at + 1], none = refusal(bars, at); if (none) return none;
  const floor = stop > 0 ? first.o * (1 - stop / 100) : 0, roof = target > 0 ? first.o * (1 + target / 100) : Infinity;
  const done = (index, price, why) => ({ first: at + 1, last: index, in: first.o, out: price, why });
  for (let index = at + 1, left = hold; index < bars.length; index += 1) {
    const bar = bars[index]; left -= 1;
    if (Math.abs(bar.o / bars[index - 1].c - 1) > JUMP) return 'jump';
    if (bar.h === bar.l || !(bar.v > 0)) continue;
    if (index > at + 1 && bar.o <= floor) return done(index, bar.o, 'stop');
    if (index > at + 1 && bar.o >= roof) return done(index, bar.o, 'target');
    // With both on one day nobody knows which came first. The worse one counts.
    if (bar.l <= floor) return done(index, floor, 'stop');
    if (bar.h >= roof) return done(index, roof, 'target');
    if (left <= 0) return done(index, bar.c, 'time');
  }
  const end = bars.length - 1;
  return done(end, bars[end].c, bars[end].day >= newest ? 'open' : 'gone');
}
const net = (from, to, cost) => (to * (1 - cost / 200)) / (from * (1 + cost / 200)) - 1;
const mean = values => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null);
const middle = values => { if (!values.length) return null; const sorted = Float64Array.from(values).sort(), half = sorted.length >> 1; return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2; };
const worstFall = values => { let top = -Infinity, worst = 0; for (const value of values) { top = Math.max(top, value); worst = Math.min(worst, value / top - 1); } return worst; };

/**
 * spec: { rule, sort, down, from, hold, stop, target, cost, places, least }
 * Shares go in one at a time through `share`, and `finish` gives the result.
 */
export function createTest(spec, index) {
  const { hold, cost, places, from, least = 0 } = spec, test = compile(spec.rule, FIELDS), order = compile(spec.sort || 'VALUE', FIELDS), room = places * 2;
  const nifty = new Map(index.map(bar => [bar.day, bar])), newest = index.at(-11)?.day ?? 0;
  const single = [], entries = new Map(), days = new Set(index.filter(bar => bar.day >= from).map(bar => bar.day)), any = { sum: 0, count: 0 };
  let looked = 0, signals = 0, locked = 0, jumps = 0, waiting = 0, open = 0;

  /** On a day with many hits only the first in order can be bought, so no more than that are remembered. */
  const before = (value, other) => (value === null ? false : other === null ? true : spec.down === false ? value < other : value > other);
  const wanted = (day, value) => { const list = entries.get(day); return !list || list.length < room || before(value, list.at(-1).value); };
  function remember(day, entry) {
    if (!entries.has(day)) entries.set(day, []);
    const list = entries.get(day); let place = list.length; while (place > 0 && before(entry.value, list[place - 1].value)) place -= 1;
    list.splice(place, 0, entry); if (list.length > room) list.pop();
  }
  return {
    share({ key, symbol }, bars) {
      let start = bars.findIndex(bar => bar.day >= from); if (start < 0) return;
      start = Math.max(1, start); if (start >= bars.length) return;
      looked += 1;
      const past = pastOf(bars), read = readerOf(past.item), series = { days: Int32Array.from(bars, bar => bar.day), closes: Float32Array.from(bars, bar => bar.c) }; let free = 0;
      const breaks = new Int32Array(bars.length); for (let at = 1; at < bars.length; at += 1) breaks[at] = breaks[at - 1] + (Math.abs(bars[at].o / bars[at - 1].c - 1) > JUMP ? 1 : 0);
      for (let at = start; at < bars.length; at += 1) {
        past.look(at);
        if (least > 0 && !(past.item.s.vol20 * past.item.s.pc >= least * 1e7)) continue;
        const later = bars[at + hold], next = bars[at + 1];
        if (later && next.o > 0 && next.v > 0 && next.h !== next.l && breaks[at + hold] === breaks[at]) { any.sum += net(next.o, later.c, cost); any.count += 1; }
        if (test.run(read) !== true) continue;
        signals += 1;
        const none = refusal(bars, at);
        if (none) { if (none === 'locked') locked += 1; else if (none === 'jump') jumps += 1; else waiting += 1; continue; }
        // Following a purchase to its end takes time, so it is done only for one that counts somewhere.
        const value = order.run(read), kept = wanted(next.day, value); if (!kept && at < free) continue;
        const trade = follow(bars, at, spec, newest); if (trade === 'jump') { jumps += 1; continue; }
        const gain = net(trade.in, trade.out, cost);
        // The same share is not bought again while it is held.
        if (at >= free) { free = trade.last; if (trade.why === 'open') open += 1; else { const a = nifty.get(bars[trade.first].day), b = nifty.get(bars[trade.last].day); single.push([bars[trade.first].day, gain, trade.last - trade.first + 1, a?.o > 0 && b ? b.c / a.o - 1 : null]); } }
        if (kept) remember(next.day, { value, key, symbol, gain, in: trade.in, out: trade.out, why: trade.why, from: next.day, to: bars[trade.last].day, series, first: trade.first, last: trade.last });
      }
      for (let at = start; at < bars.length; at += 1) days.add(bars[at].day);
    },
    finish() {
      const calendar = [...days].sort((a, b) => a - b), account = run(calendar), gains = single.map(row => row[1]), years = new Map();
      for (const [day, gain] of single) { const year = Math.floor(day / 1e4); if (!years.has(year)) years.set(year, []); years.get(year).push(gain); }
      const base = calendar.map(day => nifty.get(day)?.c ?? null), first = base.find(value => value > 0) ?? null; let last = first;
      const market = base.map(value => { last = value ?? last; return first ? last / first * RUPEES : null; });
      const endOf = (list, year, before) => { let value = before; for (let at = 0; at < calendar.length; at += 1) { if (Math.floor(calendar[at] / 1e4) > year) break; value = list[at]; } return value; };
      let mine = RUPEES, theirs = RUPEES; const span = calendar.length > 1 ? (Date.UTC(...ymd(calendar.at(-1))) - Date.UTC(...ymd(calendar[0]))) / 31_557_600_000 : 0;
      const yearly = value => (span >= 1 && value > 0 ? (value / RUPEES) ** (1 / span) - 1 : null);
      return {
        from: calendar[0] ?? null, to: calendar.at(-1) ?? null, looked, signals, locked, jumps, waiting, open,
        trades: { count: gains.length, wins: gains.filter(gain => gain > 0).length, mean: mean(gains), middle: middle(gains), best: gains.length ? gains.reduce((a, b) => Math.max(a, b)) : null, worst: gains.length ? gains.reduce((a, b) => Math.min(a, b)) : null, days: mean(single.map(row => row[2])) },
        nifty: mean(single.map(row => row[3]).filter(value => value !== null)), any: any.count ? any.sum / any.count : null,
        account: { end: account.values.at(-1) ?? RUPEES, yearly: yearly(account.values.at(-1)), fall: worstFall(account.values), bought: account.bought, invested: account.invested },
        market: first ? { end: market.at(-1), yearly: yearly(market.at(-1)), fall: worstFall(market.filter(Boolean)) } : null,
        years: [...new Set(calendar.map(day => Math.floor(day / 1e4)))].map(year => {
          const list = years.get(year) ?? [], a = endOf(account.values, year, mine), b = first ? endOf(market, year, theirs) : null, row = { year, count: list.length, wins: list.filter(gain => gain > 0).length, mean: mean(list), account: a / mine - 1, nifty: b === null ? null : b / theirs - 1 };
          mine = a; theirs = b ?? theirs; return row;
        }),
        days: calendar, mine: account.values.map(Math.round), theirs: first ? market.map(Math.round) : null, list: account.list,
      };
    },
  };
  /** One account that holds at most `places` shares, each bought with an equal part of what it is worth. */
  function run(calendar) {
    const held = new Map(), values = [], list = []; let cash = RUPEES, worth = RUPEES, bought = 0, busy = 0;
    for (const day of calendar) {
      for (const entry of entries.get(day) ?? []) {
        if (held.size >= places) break;
        if (held.has(entry.key)) continue;
        const money = Math.min(worth / places, cash); if (money < worth / places / 5) break;
        held.set(entry.key, { entry, units: money / (entry.in * (1 + cost / 200)), step: entry.first - 1, price: entry.in }); cash -= money; bought += 1;
      }
      let sum = 0;
      for (const [key, own] of held) {
        const { entry } = own;
        while (own.step < entry.last && entry.series.days[own.step + 1] <= day) { own.step += 1; own.price = entry.series.closes[own.step]; }
        if (entry.to <= day && entry.why !== 'open') { cash += own.units * entry.out * (1 - cost / 200); held.delete(key); } else sum += own.units * own.price;
        if (entry.to <= day && !own.noted) { own.noted = true; list.push({ key, symbol: entry.symbol, from: entry.from, to: entry.to, in: entry.in, out: entry.out, why: entry.why, gain: entry.gain }); }
      }
      worth = cash + sum; busy += worth > 0 ? sum / worth : 0; values.push(worth);
    }
    return { values, bought, invested: calendar.length ? busy / calendar.length : 0, list: list.slice(-500).reverse() };
  }
}
const ymd = day => [Math.floor(day / 1e4), Math.floor(day / 100) % 100 - 1, day % 100];
