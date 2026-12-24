/** Testing a scan on past prices. Every price here is made up, so each result can be worked out by hand. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIELDS, readerOf } from '../server/calc/fields.mjs';
import { dailyStats } from '../server/calc/indicators.mjs';
import { createTest, follow, pastOf, untestable } from '../server/calc/past.mjs';
import { READY_SCANS, READY_SCREENS } from '../server/scans.mjs';
import { compile } from '../server/calc/formula.mjs';
import { NIFTY } from '../server/symbols.mjs';
import { program } from './program.mjs';

const near = (a, b, text) => assert.ok(a === b || Math.abs(a - b) <= Math.abs(b) * 1e-9 + 1e-9, `${text}: ${a} is not ${b}`);
const dates = count => { const out = []; for (let at = Date.UTC(2024, 0, 1); out.length < count; at += 86_400_000) if (![0, 6].includes(new Date(at).getUTCDay())) out.push(Number(new Date(at).toISOString().slice(0, 10).replaceAll('-', ''))); return out; };
/** [open, high, low, close] rows become days with volume. */
const days = rows => { const on = dates(rows.length); return rows.map(([o, h, l, c, v = 1_000], at) => ({ day: on[at], o, h, l, c, v })); };
const flat = (count, price = 100) => days(Array.from({ length: count }, () => [price, price + 1, price - 1, price]));
function wander(count, start = 7) {
  let seed = start, close = 100; const next = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
  return days(Array.from({ length: count }, () => { const open = close * (0.99 + next() * 0.02), end = open * (0.97 + next() * 0.0605), high = Math.max(open, end) * (1 + next() * 0.01), low = Math.min(open, end) * (1 - next() * 0.01); close = end; return [open, high, low, end, 1_000 + Math.floor(next() * 9_000)]; }));
}
const SPEC = { rule: 'CHANGE > 5', sort: null, down: true, from: 0, hold: 2, stop: 0, target: 0, cost: 0, places: 1, least: 0 };
const run = (spec, index, ...shares) => { const one = createTest({ ...SPEC, ...spec }, index); shares.forEach((bars, at) => one.share({ key: 'K' + at, symbol: 'S' + at }, bars)); return one.finish(); };

test('on every day a rule sees the same figures as the live scan had that day, and nothing later', () => {
  const bars = wander(1_400), past = pastOf(bars), read = readerOf(past.item), testable = [...FIELDS.keys()].filter(name => !untestable([name]).length && name !== 'SYMBOL');
  assert.ok(testable.length > 35);
  for (const at of [1, 5, 14, 30, 200, 249, 700, 1_399]) {
    past.look(at); const bar = bars[at], live = readerOf({ i: null, f: null, or: null, elapsed: 375, s: dailyStats(bars.slice(0, at)), q: { ltp: bar.c, o: bar.o, h: bar.h, l: bar.l, v: bar.v, prev: bars[at - 1].c } });
    for (const name of testable) { const mine = read(name), theirs = live(name); if (theirs === null) assert.equal(mine, null, `${name} on day ${at}`); else if (/^(EMA|ATR)/.test(name)) assert.ok(Math.abs(mine / theirs - 1) < 1e-3, `${name} on day ${at}`); else near(mine, theirs, `${name} on day ${at}`); }
  }
  // A crash the day after changes nothing about the day itself.
  const other = bars.map((bar, at) => (at > 700 ? { ...bar, o: 1, h: 2, l: 0.5, c: 1, v: 1 } : bar)), after = pastOf(other), again = readerOf(after.item); past.look(700); after.look(700);
  for (const name of testable) assert.deepEqual(again(name), read(name), name);
});
test('a purchase is at the next open, and ends after the days, at the stop or at the target', () => {
  const rows = [[100, 101, 99, 100], [100, 107, 99, 106], [108, 112, 104, 110], [111, 125, 105, 120], [90, 95, 85, 92], [92, 93, 91, 92]], bars = days(rows), sold = (patch, list = bars) => { const trade = follow(list, 1, { hold: 2, ...patch }); return typeof trade === 'string' ? trade : [trade.last, Math.round(trade.out * 100) / 100, trade.why]; };
  assert.equal(follow(bars, 1, { hold: 2 }).in, 108); assert.deepEqual(sold({}), [3, 120, 'time']); assert.deepEqual(sold({ hold: 1 }), [2, 110, 'time']);
  assert.deepEqual(sold({ target: 10 }), [3, 118.8, 'target']); assert.deepEqual(sold({ stop: 2 }), [2, 105.84, 'stop'], 'the day of the purchase counts too');
  assert.deepEqual(sold({ stop: 2, target: 10 }, days([rows[0], rows[1], [108, 110, 107, 109], rows[3]])), [3, 105.84, 'stop'], 'both on one day counts as the stop');
  assert.deepEqual(sold({ hold: 5, stop: 10 }), [4, 90, 'stop'], 'an open below the stop sells at that open');
  assert.equal(sold({}, bars.slice(0, 2)), 'waiting'); assert.deepEqual(sold({ hold: 9 }), [5, 92, 'open']); assert.equal(follow(bars, 1, { hold: 9 }, 20_990_101).why, 'gone');
  assert.equal(sold({}, days([rows[0], rows[1], [111, 111, 111, 111], rows[3]])), 'locked'); assert.equal(sold({}, days([rows[0], rows[1], [50, 55, 48, 52], rows[3]])), 'jump', 'a split that is missing from the prices');
  assert.deepEqual(sold({ hold: 1 }, days([rows[0], rows[1], rows[2], [90, 90, 90, 90], [85, 88, 80, 86]])), [2, 110, 'time']); assert.deepEqual(sold({ hold: 2 }, days([rows[0], rows[1], rows[2], [90, 90, 90, 90], [85, 88, 80, 86]])), [4, 86, 'time'], 'nobody could sell on the locked day');
});
test('the account, the costs and the market beside it add up by hand', () => {
  // Up 6% on day 1. Bought on day 2 at 100, sold on day 3 at 120.
  const share = days([[100, 101, 99, 100], [100, 107, 99, 106], [100, 111, 99, 110], [110, 121, 109, 120], [120, 121, 119, 120], [120, 121, 119, 120]]), index = days([[1000, 1001, 999, 1000], [1000, 1001, 999, 1000], [1000, 1011, 999, 1010], [1010, 1051, 1009, 1050], [1050, 1101, 1049, 1100], [1100, 1101, 1099, 1100]]);
  const rule = 'CHANGE > 5 and PRICE < 107', plain = run({ rule }, index, share); assert.equal(plain.signals, 1); assert.equal(plain.trades.count, 1); near(plain.trades.mean, 0.2, 'gain'); near(plain.nifty, 0.05, 'NIFTY on those days'); near(plain.account.end, 120_000, 'account'); near(plain.market.end, 110_000, 'NIFTY');
  assert.deepEqual(plain.mine, [100_000, 100_000, 110_000, 120_000, 120_000, 120_000]); assert.deepEqual(plain.list.map(row => [row.symbol, row.in, row.out, row.why]), [['S0', 100, 120, 'time']]);
  const costs = run({ rule, cost: 2 }, index, share); near(costs.trades.mean, 120 * 0.99 / (100 * 1.01) - 1, 'gain after costs'); near(costs.account.end, 100_000 * 120 * 0.99 / (100 * 1.01), 'account after costs');
  const half = run({ rule, places: 2 }, index, share); near(half.account.end, 110_000, 'half the money stays idle with two places'); assert.equal(half.years.length, 1); near(half.years[0].account, 0.1, 'year'); near(half.years[0].nifty, 0.1, 'NIFTY in the year');
});
test('with more hits than places the first in order are bought, and a share is not bought twice', () => {
  const make = (jump, last) => days([[100, 101, 99, 100], [100, 100 + jump + 1, 99, 100 + jump], [100, 111, 99, 100], [100, last + 1, 98, last], [last, last + 1, last - 1, last], [last, last + 1, last - 1, last]]);
  const rule = 'CHANGE > 5 and PREV = 100 and PRICE < 110', index = flat(6), result = run({ rule, sort: 'CHANGE' }, index, make(6, 150), make(9, 110), make(7, 90)); assert.equal(result.trades.count, 3); assert.equal(result.account.bought, 1); assert.equal(result.list[0].symbol, 'S1'); near(result.account.end, 110_000, 'the biggest riser');
  assert.equal(run({ rule, sort: 'CHANGE', down: false }, index, make(6, 150), make(9, 110)).list[0].symbol, 'S0');
  const often = run({ rule: 'CHANGE > -50', hold: 2 }, flat(9), flat(9)); assert.equal(often.signals, 8); assert.deepEqual([often.trades.count, often.open], [3, 1], 'the next purchase waits for the sale'); assert.equal(often.waiting, 1); near(often.any, 0, 'any share, any day');
});
test('ready-made scans that daily prices can answer are accepted, the others say what is missing', () => {
  const missing = [...READY_SCANS, ...READY_SCREENS].map(scan => [scan.name, untestable(compile(scan.rule, FIELDS).fields)]); assert.ok(missing.some(([, names]) => !names.length)); assert.ok(missing.some(([, names]) => names.length));
  assert.deepEqual(untestable(['PRICE', 'VWAP', 'PE', 'RSI']), ['VWAP', 'PE']);
});
test('in the whole program: a test runs beside it, can be stopped, and says no in plain words', async t => {
  const { app, ask, until } = await program(t), shares = app.symbols.shares().slice(0, 12), body = { rule: 'CHANGE > 0', universe: 'all', years: 3, hold: 5, least: 0 };
  await assert.rejects(async () => ask('/past-test', body), /No price history is here yet/);
  for (const key of [NIFTY, ...shares.map(row => row.key)]) await app.history.fillDays(key);
  await assert.rejects(async () => ask('/past-test', { ...body, rule: 'PRICE > VWAP and PE < 20' }), /not known: Average price today \(VWAP\), P\/E/);
  await assert.rejects(async () => ask('/past-test', { ...body, hold: 0 }), /days to hold must be between 1 and 250/); await assert.rejects(async () => ask('/past-test', { ...body, rule: 'CHANGE >' }), /stops too early/);
  const begun = await ask('/past-test', body); assert.equal(begun.running.total, 12); await assert.rejects(async () => ask('/past-test', body), /Another test is running/);
  await until(async () => !(await ask('/past-test')).running, 'the result'); const { last } = await ask('/past-test');
  assert.equal(last.error, null); assert.equal(last.result.looked, 12); assert.ok(last.result.trades.count > 100); assert.equal(last.result.mine.length, last.result.days.length); assert.equal(last.hindsight, false); assert.ok(last.asked >= 12);
  // The worker gives what the sum gives here.
  const spec = { ...last.spec, from: last.result.from }, own = createTest(spec, app.store.days(NIFTY, 5_000)); for (const share of shares) own.share(share, app.store.days(share.key, 5_000)); const here = own.finish(); near(last.result.account.end, here.account.end, 'account'); assert.equal(last.result.trades.count, here.trades.count);
  await ask('/past-test', { ...body, universe: 'top500' }); await ask('/past-test', undefined, 'DELETE'); assert.equal((await ask('/past-test')).running, null); assert.equal((await ask('/past-test')).last.at, last.at, 'the result before stays');
  // A copy can be put back while a test runs.
  await ask('/backup', {}); await ask('/past-test', body); await ask('/restore', { name: app.backups()[0].name }); assert.equal((await ask('/past-test')).running, null); assert.equal(app.store.days(NIFTY, 5).length, 5);
});
