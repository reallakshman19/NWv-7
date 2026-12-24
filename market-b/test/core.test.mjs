import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createAuth, createTokenBox } from '../server/auth.mjs';
import { compile, FormulaError } from '../server/calc/formula.mjs';
import { FIELDS, readerOf } from '../server/calc/fields.mjs';
import { atr, dailyStats, ema, liveRsi, macd, pivots, rsi, sma } from '../server/calc/indicators.mjs';
import { chainFigures, futureReading, maxPain } from '../server/calc/options.mjs';
import { createClock, dayNumber, dayText } from '../server/clock.mjs';
import { createLimiter } from '../server/limiter.mjs';
import { request } from '../server/net.mjs';
import { decode, encode, FEED_RESPONSE } from '../server/proto.mjs';
import { createStore, SCHEMA } from '../server/store.mjs';
import { at, handClock, tempFolder } from './helpers.mjs';

const value = (text, values = {}) => compile(text, new Map(Object.keys({ A: 1, B: 1, C: 1, NAME: 1, ...values }).map(key => [key, 1]))).run(name => ({ A: 4, B: 2, C: null, NAME: 'Power', ...values })[name]);

test('formulas follow the usual order of operations', () => {
  assert.equal(value('1 + 2 * 3'), 7);
  assert.equal(value('(1 + 2) * 3'), 9);
  assert.equal(value('10 - 4 - 3'), 3);
  assert.equal(value('-A + 6'), 2);
  assert.equal(value('A / B'), 2);
  assert.equal(value('round(10 / 3, 2)'), 3.33);
  assert.equal(value('max(A, B, 3)'), 4);
  assert.equal(value('if(A > B, 1, 2)'), 1);
  assert.equal(value('A > 1 and B > 5 or A = 4'), true);
  assert.equal(value('not A > 5'), true);
  assert.equal(value('between(A, 3, 5)'), true);
  assert.equal(value('name = "power"'), true);
});
test('a missing figure is never taken for zero', () => {
  assert.equal(value('C < 5'), false);
  assert.equal(value('C + 1'), null);
  assert.equal(value('A / 0'), null);
  assert.equal(value('known(C)'), false);
  assert.equal(value('not C'), false);
});
test('a harmful or broken formula is refused before it is kept', () => {
  for (const text of ['constructor', 'A.constructor', 'process.exit()', 'this', 'A[0]', '__proto__', 'fetch("x")', 'A = `x`', 'A; B', '() => 1', 'toString()', 'A > ', '(A', 'A B', '1 < 2 < 3', '', ' ', '(('.repeat(60) + 'A', 'A + '.repeat(500) + 'A', 'x'.repeat(3000), 'pow(2)', '"a'])
    assert.throws(() => compile(text, FIELDS), FormulaError, text.slice(0, 20));
  assert.equal(value('pow(10, 400)'), null);
});
test('every field in the list reads from an empty share without failing', () => {
  const read = readerOf({ q: null, s: null, f: null, i: null, or: null, elapsed: 0 });
  for (const name of FIELDS.keys()) assert.equal(read(name), null, name);
});

test('indicators match values worked out by hand', () => {
  assert.deepEqual(sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
  assert.deepEqual(ema([1, 2, 3, 4], 3).map(item => item && Math.round(item * 1000) / 1000), [null, null, 2, 3]);
  const closes = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.00];
  assert.equal(rsi(closes)[14].toFixed(2), '70.46');
  assert.equal(rsi(closes)[15].toFixed(2), '66.25');
  assert.equal(rsi(Array(20).fill(5)).at(-1), 50);
  assert.equal(atr([{ h: 2, l: 1, c: 1.5 }, { h: 3, l: 2, c: 2.5 }, { h: 3, l: 2, c: 2 }], 2)[2], 1.25);
  assert.deepEqual(pivots({ h: 12, l: 6, c: 9 }), { p: 9, r1: 12, s1: 6, r2: 15, s2: 3 });
  assert.equal(macd(Array.from({ length: 60 }, () => 5)).at(-1).line, 0);
});
test('day statistics leave today out and stay empty where history is short', () => {
  const bars = Array.from({ length: 30 }, (_, index) => ({ day: 20260101 + index, o: 1, h: index + 2, l: index, c: index + 1, v: 100 }));
  const stats = dailyStats(bars);
  assert.equal(stats.pc, 30); assert.equal(stats.vol20, 100); assert.equal(stats.sma20, 20.5); assert.equal(stats.sma50, null); assert.equal(stats.year, null); assert.equal(stats.high52, 31);
  assert.equal(liveRsi(stats, 31), 100);
  assert.equal(dailyStats([]), null);
});
test('option figures', () => {
  const leg = (oi, ltp = 10, iv = 12, oiPrev = 1) => ({ oi, ltp, iv, oiPrev });
  const strikes = [{ strike: 90, call: leg(1), put: leg(9) }, { strike: 100, call: leg(5), put: leg(5) }, { strike: 110, call: leg(9), put: leg(1) }];
  assert.equal(maxPain(strikes), 100);
  const figures = chainFigures({ spot: 101, strikes });
  assert.equal(figures.pcr, 1); assert.equal(figures.atm, 100); assert.equal(figures.mostCalls, 110); assert.equal(figures.mostPuts, 90); assert.equal(figures.straddle, 20); assert.equal(figures.callChange, 12);
  assert.equal(maxPain([]), null);
  assert.deepEqual([futureReading(1, 1), futureReading(-1, 1), futureReading(1, -1), futureReading(-1, -1), futureReading(null, 1)], ['New buying', 'New selling', 'Sellers leaving', 'Buyers leaving', null]);
});

test('the clock follows the December 2026 hours', () => {
  const time = handClock('2026-12-22 09:05'), clock = createClock({ now: time.now });
  const phases = Object.fromEntries([['08:59', 'closed'], ['09:00', 'preopen'], ['09:15', 'open'], ['15:29', 'open'], ['15:30', 'auction'], ['15:40', 'late'], ['15:45', 'closed']].map(([hour, phase]) => { time.set('2026-12-22 ' + hour); assert.equal(clock.session().phase, phase, hour); return [hour, phase]; }));
  assert.equal(Object.keys(phases).length, 7);
  time.set('2026-12-22 15:44'); assert.equal(clock.latestClose(), '2026-12-21'); assert.equal(clock.latestSession(), '2026-12-22');
  time.set('2026-12-22 15:45'); assert.equal(clock.latestClose(), '2026-12-22');
  time.set('2026-12-26 12:00'); assert.equal(clock.latestClose(), '2026-12-24', 'Christmas and the weekend are skipped');
  time.set('2026-12-22 20:00'); assert.equal(clock.moving(), true, 'MCX still trades'); time.set('2026-12-22 23:31'); assert.equal(clock.moving(), false);
  time.set('2027-01-04 10:00'); assert.equal(clock.calendarKnown(), true); assert.equal(clock.isTradingDay('2027-03-22'), false); time.set('2028-01-04 10:00'); assert.equal(clock.calendarKnown(), false);
  const known = createClock({ now: time.now, holidays: () => new Map([['2028-01-26', 'Republic Day']]) });
  assert.equal(known.calendarKnown(), true); assert.equal(known.isTradingDay('2028-01-26'), false);
  assert.equal(dayText(dayNumber('2026-12-22')), '2026-12-22');
});

test('the limiter keeps inside every window and lets screens go first', async () => {
  const time = handClock(1_000_000), order = [];
  const limiter = createLimiter([[1_000, 4], [10_000, 8]], { now: time.now, wait: time.setTimer });
  const ask = (name, background) => limiter.take(background).then(() => order.push([name, time.now() - 1_000_000]));
  for (let index = 0; index < 5; index += 1) ask('b' + index, true);
  await time.settle();
  assert.equal(order.length, 3, 'background work may use three of the four');
  ask('screen', false); await time.settle();
  assert.deepEqual(order.at(-1), ['screen', 0]);
  await time.pass(1_000); assert.equal(order.length, 6);
  for (let index = 0; index < 4; index += 1) ask('s' + index, false);
  await time.pass(500); const now = order.length;
  await time.pass(9_000); assert.ok(order.length > now);
  for (const [, moment] of order) assert.ok(order.filter(([, other]) => other <= moment && moment - other < 1_000).length <= 4);
  for (const [, moment] of order) assert.ok(order.filter(([, other]) => other <= moment && moment - other < 10_000).length <= 8);
  limiter.pause(5_000); const before = order.length; ask('later', false); await time.pass(4_000); assert.equal(order.length, before); await time.pass(20_000); assert.equal(order.at(-1)[0], 'later');
});

test('stream messages survive a round trip, and damaged ones are refused', () => {
  const message = { type: 1, feeds: { 'NSE_EQ|X': { fullFeed: { marketFF: { ltpc: { ltp: 101.5, ltt: 1797900000000, ltq: 5, cp: 100 }, marketLevel: { bidAskQuote: [{ bidQ: 10, bidP: 101.4, askQ: 7, askP: 101.6 }] }, atp: 101, vtt: 12345, oi: 0.5 } }, requestMode: 1 } }, currentTs: 1797900000100 };
  const back = decode(FEED_RESPONSE, encode(FEED_RESPONSE, message));
  assert.equal(back.feeds['NSE_EQ|X'].fullFeed.marketFF.ltpc.ltp, 101.5);
  assert.equal(back.feeds['NSE_EQ|X'].fullFeed.marketFF.vtt, 12345);
  assert.equal(back.feeds['NSE_EQ|X'].fullFeed.marketFF.marketLevel.bidAskQuote[0].askP, 101.6);
  assert.equal(back.currentTs, 1797900000100);
  assert.throws(() => decode(FEED_RESPONSE, encode(FEED_RESPONSE, message).subarray(0, 30)));
});

test('the store writes all or nothing, and a restored backup is identical', t => {
  const places = tempFolder(), store = createStore(places.database);
  store.putDays('K', [[20261221, 1, 2, 0.5, 1.5, 10, 0], [20261222, 1, 2, 0.5, 1.6, 10, 0]]);
  assert.throws(() => store.together(() => { store.putDays('K', [[20261223, 1, 1, 1, 1, 1, 0]]); throw new Error('stop'); }));
  assert.equal(store.days('K').length, 2);
  store.putDoc('list', 'a', { name: 'First', keys: ['K'] });
  const { file } = store.backup(places.backups, '2026-12-22');
  store.putDoc('list', 'a', { name: 'Changed' }); store.putDays('K', [[20261221, 9, 9, 9, 9, 9, 0]]);
  store.restore(file);
  assert.equal(store.doc('list', 'a').name, 'First'); assert.equal(store.days('K')[0].c, 1.5);
  fs.writeFileSync(path.join(places.backups, 'broken.sqlite'), 'not a database');
  assert.throws(() => store.restore(path.join(places.backups, 'broken.sqlite')));
  assert.equal(store.doc('list', 'a').name, 'First', 'a broken backup changes nothing');
  for (let day = 1; day <= 20; day += 1) store.backup(places.backups, '2026-11-' + String(day).padStart(2, '0'), 14);
  assert.equal(fs.readdirSync(places.backups).filter(name => /^market-b-/.test(name)).length, 14);
  store.run(`PRAGMA user_version = ${SCHEMA + 1}`); store.close();
  assert.throws(() => createStore(places.database), /newer Market\(Desktop\)/);
});

test('the token is checked, hidden and kept only in its own private file', t => {
  const places = tempFolder(), expires = at('2027-12-22 03:30');
  const token = ['a'.repeat(12), Buffer.from(JSON.stringify({ exp: expires / 1000 })).toString('base64url'), 'c'.repeat(20)].join('.');
  let now = at('2026-12-22 10:00');
  const box = createTokenBox({ folder: places.secrets, now: () => now });
  assert.equal(box.status().state, 'missing');
  assert.throws(() => box.save('no spaces allowed here at all'));
  box.save(` ${token}\n`);
  assert.equal(box.read(), token); assert.equal(box.status().expires, expires); assert.equal(box.status().renewSoon, false);
  assert.ok(!JSON.stringify(box.status()).includes(token));
  assert.equal(box.hide(`failed with ${token}`), 'failed with [token]');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(places.secrets, 'upstox-token')).mode & 0o777, 0o600);
  now = at('2027-12-01 10:00'); assert.equal(box.status().renewSoon, true);
  now = at('2027-12-23 10:00'); assert.equal(box.status().state, 'expired'); assert.equal(box.read(), '');
  now = at('2027-12-01 10:00'); box.markRefused(); assert.equal(box.read(), ''); assert.equal(box.status().state, 'refused');
  box.remove(); assert.equal(createTokenBox({ folder: places.secrets }).status().state, 'missing');
});
test('only this PC, this address and a signed-in page are let in', t => {
  const auth = createAuth({ folder: tempFolder().secrets, port: 4310 });
  const ask = (headers, method = 'GET') => ({ method, headers: { host: '127.0.0.1:4310', ...headers } });
  assert.equal(auth.hostOk(ask({})), true); assert.equal(auth.hostOk(ask({ host: 'evil.example:4310' })), false); assert.equal(auth.hostOk(ask({ host: '127.0.0.1:80' })), false);
  assert.equal(auth.fromHere(ask({ origin: 'https://evil.example' })), false); assert.equal(auth.fromHere(ask({ 'sec-fetch-site': 'cross-site' })), false); assert.equal(auth.fromHere(ask({ 'sec-fetch-site': 'same-site' })), false);
  assert.equal(auth.fromHere(ask({ origin: 'http://127.0.0.1:4310' }, 'POST')), false, 'a form can not add our header'); assert.equal(auth.fromHere(ask({ origin: 'http://127.0.0.1:4310', 'x-market-b': '1' }, 'POST')), true);
  assert.equal(auth.signedIn(ask({})), false);
  assert.match(auth.cookie(), /HttpOnly; SameSite=Strict/);
  assert.equal(auth.signedIn(ask({ cookie: 'other=1; ' + auth.cookie().split(';')[0] })), true);
  const key = auth.launchPath().split('key=')[1];
  assert.equal(auth.takeLaunchKey('wrong'), false); assert.equal(auth.takeLaunchKey(key), true); assert.equal(auth.takeLaunchKey(key), false, 'a launch link works once');
});
test('only listed sources can be reached, and only over https', async () => {
  for (const url of ['https://www.nseindia.com/api/x', 'http://api.upstox.com/v2', 'https://api.upstox.com.evil.example/', 'https://127.0.0.1/']) await assert.rejects(request(url, { fetchImpl: () => assert.fail('must not be called') }), /allowed sources/);
});
