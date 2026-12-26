import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../server/app.mjs';
import { createTokenBox } from '../server/auth.mjs';
import { createClock } from '../server/clock.mjs';
import { joinBars } from '../server/history.mjs';
import { createJobs } from '../server/jobs.mjs';
import { createLive, testMessage } from '../server/live.mjs';
import { createStore } from '../server/store.mjs';
import { at, fakeServices, fakeSocket, handClock, quietWorld, SHARES, tempFolder } from './helpers.mjs';

const TOKEN = 'made-up-token-for-tests-0123456789';
const [AAA, BBB, CCC, DDD] = SHARES.map(row => row.instrument_key), NIFTY = 'NSE_INDEX|Nifty 50';

/** A whole program with made-up services, not started: each test moves it by hand. */
async function program(t, moment, { token = TOKEN, historyTo } = {}) {
  const places = tempFolder(), time = handClock(moment), services = fakeServices({ token: TOKEN, historyTo });
  const tokens = createTokenBox({ folder: places.secrets, now: time.now });
  if (token) tokens.save(token);
  services.state.symbols = undefined;
  const lines = [];
  const app = createApp({ paths: places, tokens, now: time.now, fetchImpl: services.fetchImpl, WebSocketImpl: fakeSocket().Socket, makeWorld: quietWorld, wait: time.jump, log: line => lines.push(line) });
  t.after(() => app.stop());
  const { NSE_FILE } = await import('./helpers.mjs');
  // The real list has tens of thousands of rows and a short one is refused, so pad it with ended contracts.
  services.state.symbols = [...NSE_FILE, ...Array.from({ length: 5_000 }, (_, index) => ({ segment: 'NSE_FO', name: 'OLD', instrument_type: 'CE', underlying_key: 'NSE_EQ|OLD', instrument_key: 'NSE_FO|old' + index, expiry: Date.parse('2026-11-24T18:29:59Z'), strike_price: index, trading_symbol: 'OLD ' + index }))];
  await app.symbols.refresh();
  return { app, time, services, lines, places };
}
const heard = app => { const events = []; app.live.addScreen('screen-1', (type, body) => events.push([type, body])); return events; };

test('symbols: shares, indices and futures can be found, bonds stay out of the shares and ended contracts are gone', async t => {
  const { app } = await program(t, '2026-12-22 10:00');
  assert.equal(app.symbols.shares().length, 4);
  assert.equal(app.symbols.search('aaa')[0].key, AAA); assert.equal(app.symbols.search('nifty')[0].key, NIFTY);
  assert.equal(app.symbols.search('aaa fut')[0].key, 'NSE_FO|2'); assert.equal(app.symbols.search('omr/inr')[0].key, 'FX|OMR/INR'); assert.equal(app.symbols.search('gold')[0].key, 'METAL|XAU');
  const [bond] = app.symbols.search('bond'); assert.deepEqual([bond.kind, bond.paper], ['Bond', true]); assert.equal(app.symbols.byIsin('INE000X07011').key, bond.key); assert.equal(app.scans.sharesIn('all').length, 4);
  assert.deepEqual(app.symbols.search('  '), []); assert.deepEqual(app.symbols.search('%_'), []);
  assert.deepEqual(app.symbols.expiries(NIFTY), [20261229]);
  assert.deepEqual([...app.symbols.withFutures()], [AAA]);
  assert.equal(app.store.get("SELECT COUNT(*) AS n FROM instruments WHERE name='OLD'").n, 0);
});

test('history: the newest day comes from the same-day address, and the next day only the gap is fetched', async t => {
  const { app, time, services } = await program(t, '2026-12-22 17:00');
  const rows = await app.history.days(AAA);
  assert.equal(rows[0].day, 20250602); assert.equal(rows.at(-1).day, 20261222); assert.equal(rows.at(-1).c, 155);
  assert.equal(app.history.coverage(AAA).day.last, 20261222);
  const before = services.calls.length;
  await app.history.days(AAA); assert.equal(services.calls.length, before, 'nothing is fetched twice');
  time.set('2026-12-24 17:00'); services.state.historyTo = '2026-12-24';
  assert.equal((await app.history.days(AAA)).at(-1).day, 20261224);
  assert.equal(services.calls.length, before + 1, 'one request fills two missing days');
});
test('history: a day whose prices have not arrived is not marked as held', async t => {
  const { app, time, services } = await program(t, '2026-12-23 17:00');
  await app.history.days(AAA);
  assert.equal(app.history.coverage(AAA).day.last, 20261221);
  await app.history.fillMinutes(AAA, 3);
  assert.equal(app.history.coverage(AAA).minute.last, 20261221);
  assert.equal(app.history.gaps()[0].symbol, 'AAA');
  services.state.historyTo = services.state.today = '2026-12-23'; time.set('2026-12-23 18:00');
  await app.history.days(AAA); await app.history.fillMinutes(AAA, 3);
  assert.equal(app.history.coverage(AAA).day.last, 20261223); assert.equal(app.history.coverage(AAA).minute.last, 20261223); assert.equal(app.history.gaps().length, 0);
});
test('history: before the next morning, yesterday\'s minutes are taken from the history as soon as it has them', async t => {
  const { app, services, time } = await program(t, '2026-12-23 06:00', { historyTo: '2026-12-21' }); services.state.overnight = true;
  await app.history.fillMinutes(AAA, 3); assert.equal(app.history.coverage(AAA).minute.last, 20261221);
  services.state.historyTo = '2026-12-22'; time.set('2026-12-23 06:20'); await app.history.fillMinutes(AAA, 3); assert.equal(app.history.coverage(AAA).minute.last, 20261222);
});
test('history: after a split every older price is fetched again', async t => {
  const { app, time, services } = await program(t, '2026-12-21 17:00', { historyTo: '2026-12-21' });
  const old = (await app.history.days(AAA)).at(-1).c;
  services.state.factor = 0.5; services.state.historyTo = '2026-12-23'; time.set('2026-12-23 17:00');
  const rows = await app.history.days(AAA);
  assert.equal(rows.find(row => row.day === 20261221).c, Math.round(old * 50) / 100);
  assert.ok(rows.every((row, index) => !index || Math.abs(row.c / rows[index - 1].c - 1) < 0.05), 'no false jump is left');
});
test('history: closing prices become the day\'s bar, except where they show a split', async t => {
  const { app, services } = await program(t, '2026-12-22 15:50');
  for (const key of [AAA, BBB]) await app.history.fillDays(key);
  app.store.run('DELETE FROM candles_day WHERE day=20261222'); app.store.run("UPDATE coverage SET last=20261221 WHERE kind='day'");
  const held = app.store.get('SELECT c FROM candles_day WHERE key=? AND day=20261221', AAA).c;
  const quote = (last, previous) => ({ last_price: last, prev_close_price: previous, ohlc: { open: last - 1, high: last + 1, low: last - 2 }, volume: 500, last_trade_time: String(at('2026-12-22 15:39')) });
  services.state.quotes = new Map([[AAA, quote(held + 1, held)], [BBB, quote(held / 2, held / 2)]]);
  assert.match(await app.board.closeDay(), /^1 closing/);
  assert.equal(app.store.days(AAA).at(-1).day, 20261222); assert.equal(app.store.days(BBB).at(-1).day, 20261221);
  assert.equal(app.history.coverage(BBB).day.complete, 0, 'the share with the split is fetched again');
});
test('minutes are joined from 09:15, not from the full hour', () => {
  const start = at('2026-12-22 09:15') / 60_000;
  const rows = Array.from({ length: 375 }, (_, index) => ({ t: start + index, o: index, h: index + 1, l: index - 1, c: index, v: 1, oi: 0 }));
  const five = joinBars(rows, 5), hour = joinBars(rows, 60);
  assert.equal(five.length, 75); assert.deepEqual([five[0].t, five[0].o, five[0].c, five[0].h, five[0].v], [start, 0, 4, 5, 5]);
  assert.equal(hour.length, 7); assert.equal(hour[1].t, start + 60); assert.equal(hour.at(-1).v, 15);
});

test('scans: rules over all shares, with a token and without', async t => {
  const { app, services } = await program(t, '2026-12-22 11:00');
  for (const key of [AAA, BBB, CCC, DDD]) await app.history.fillDays(key);
  const quote = (last, volume, open = 154) => ({ last_price: last, prev_close_price: 155, average_price: 156, ohlc: { open, high: Math.max(last, open), low: 150 }, volume, last_trade_time: String(at('2026-12-22 10:59')) });
  services.state.quotes = new Map([[AAA, quote(165, 5000)], [BBB, quote(150, 9000)], [CCC, quote(158, 100)]]);
  await app.board.pull();
  const result = app.scans.run({ rule: 'VOLUME_X > 2 and CHANGE > 1', columns: ['PRICE', 'VOLUME_X', 'SYMBOL'], sort: 'CHANGE' });
  assert.deepEqual(result.rows.map(row => row.values), [[165, 5, 'AAA']]); assert.equal(result.looked, 4);
  assert.deepEqual(app.scans.run({ rule: 'PRICE > 0', sort: 'PRICE' }).rows.map(row => row.symbol), ['AAA', 'CCC', 'BBB'], 'a share without a price is not a hit');
  assert.deepEqual(app.scans.run({ rule: 'PRICE > 0', sort: 'PRICE', down: false }).rows.map(row => row.symbol), ['BBB', 'CCC', 'AAA']);
  assert.deepEqual(app.scans.run({ rule: 'PRICE > 0', universe: 'futures' }).rows.map(row => row.symbol), ['AAA']);
  assert.throws(() => app.scans.run({ rule: 'PRICE > 0', universe: 'moon' }), /no such group/);
  const breadth = app.board.breadth(); assert.deepEqual([breadth.up, breadth.down, breadth.same], [2, 1, 0]);

  const alone = await program(t, '2026-12-22 11:00', { token: '' });
  await alone.app.board.pull();
  assert.equal(alone.app.board.info().source, 'NSE\'s own service, a few minutes late');
  assert.equal(alone.app.scans.run({ rule: 'CHANGE > 3' }).found, 4); assert.equal(alone.app.live.get(NIFTY).ltp, 1010);
});
test('scans: 3,000 shares take well under two seconds', async t => {
  const { app } = await program(t, '2026-12-22 11:00');
  app.store.together(() => { for (let index = 0; index < 3_000; index += 1) app.store.run('INSERT INTO instruments VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', 'NSE_EQ|T' + index, 'NSE_EQ', 'T' + index, 'Test ' + index, 'T' + index, 'EQ', null, null, 1, null, 0, 20261222, null); });
  app.symbols.load();
  const bars = Array.from({ length: 260 }, (_, index) => [20250101 + index, 100, 102, 99, 100 + index % 7, 1000, 0]);
  for (let index = 0; index < 3_000; index += 1) { app.live.put('NSE_EQ|T' + index, { ltp: 100 + index % 50, prev: 100, v: index, atp: 100, h: 160, l: 90, o: 100, t: at('2026-12-22 10:59') }, 'board'); app.store.putDays('NSE_EQ|T' + index, bars); }
  await app.history.warm(app.symbols.shares().map(row => row.key));
  const result = app.scans.run({ rule: 'RSI < 80 and PRICE > SMA50 and VOLUME_X > 0.5 and CHANGE > 5', columns: ['PRICE', 'CHANGE', 'RSI', 'YEAR', 'HIGH52', 'SMA200'], sort: 'VOLUME_X' });
  assert.ok(result.found > 100); assert.ok(result.ms < 2_000, `took ${result.ms} ms`);
});

test('alerts: fire once when a rule becomes true, and not again after a restart', async t => {
  const { app, time, places } = await program(t, '2026-12-22 11:00');
  const events = heard(app), fired = () => events.filter(([type]) => type === 'alert').length;
  const price = async value => { app.live.put(AAA, { ltp: value, prev: 100, t: time.now() }, 'stream'); app.alerts.onPrices(new Set([AAA])); time.set(new Date(time.now() + 330 * 60_000 + 61_000).toISOString().slice(0, 16).replace('T', ' ')); };
  await price(120);
  app.alerts.save('r1', { scope: 'symbol', target: AAA, rule: 'PRICE > 110', repeat: 'once' });
  await price(121); assert.equal(fired(), 0, 'it was already true when it was added');
  await price(105); await price(111); assert.equal(fired(), 1);
  await price(105); await price(112); assert.equal(fired(), 1, 'once means once');
  assert.equal(app.store.doc('alert', 'r1').on, false);

  app.alerts.save('r2', { scope: 'symbol', target: AAA, rule: 'PRICE < 100', repeat: 'daily', name: 'Low' });
  await price(99); await price(101); await price(98); assert.equal(fired(), 2, 'daily fires once a day');
  time.set('2026-12-23 10:00'); await price(101); await price(97); assert.equal(fired(), 3);
  assert.equal(events.filter(([type]) => type === 'alert').at(-1)[1].title, 'Low'); assert.equal(app.alerts.log().length, 3);

  app.alerts.save('r3', { scope: 'symbol', target: AAA, rule: 'PRICE < 98', repeat: 'every' });
  const store = app.store.doc('alert', 'r3'); assert.equal(store.was[AAA], true);
  app.store.backup(places.backups, 'x');
  app.alerts.load(); await price(96); assert.equal(fired(), 3, 'still true, so nothing new');
  assert.throws(() => app.alerts.save('bad', { scope: 'symbol', target: AAA, rule: 'PRICE >', repeat: 'once' }));
  assert.throws(() => app.alerts.save('bad', { scope: 'scan', target: 'nothing', repeat: 'once' }), /no longer exists/);
});
test('alerts: a new hit in a scan fires, the hits already there do not', async t => {
  const { app, services } = await program(t, '2026-12-22 11:00');
  const quote = last => ({ last_price: last, prev_close_price: 100, ohlc: { open: 100, high: last, low: 90 }, volume: 1, last_trade_time: String(at('2026-12-22 10:59')) });
  const events = heard(app), fired = () => events.filter(([type]) => type === 'alert').length;
  app.store.putDoc('scan', 'mine', { name: 'Mine', rule: 'CHANGE > 5', columns: ['PRICE'], universe: 'all' });
  app.alerts.save('s', { scope: 'scan', target: 'mine', repeat: 'every' });
  services.state.quotes = new Map([[AAA, quote(110)]]); await app.runBoard(true); assert.equal(fired(), 0);
  services.state.quotes.set(BBB, quote(108)); await app.runBoard(true); assert.equal(fired(), 1);
  await app.runBoard(true); assert.equal(fired(), 1);
  assert.equal(app.scans.counts().find(row => row.id === 'mine').found, 2);
});

test('options: chain, figures, five-minute copies and an earlier look', async t => {
  const { app, time, services } = await program(t, '2026-12-22 11:02');
  const chain = await app.options.chain(NIFTY, 20261229);
  assert.equal(chain.figures.pcr, 0.75); assert.equal(chain.figures.atm, 1000); assert.equal(chain.lot, 50); assert.equal(app.live.get('PCR|NIFTY').ltp, 0.75);
  const asked = services.calls.length; await app.options.chain(NIFTY, 20261229); assert.equal(services.calls.length, asked, 'two screens share one answer');
  time.set('2026-12-22 11:07'); await app.options.chain(NIFTY, 20261229);
  assert.deepEqual(app.options.times(NIFTY, 20261229, '2026-12-22'), [at('2026-12-22 11:00'), at('2026-12-22 11:05')]);
  const earlier = app.options.earlier(NIFTY, 20261229, at('2026-12-22 11:04')); assert.equal(earlier.at, at('2026-12-22 11:00')); assert.equal(earlier.strikes[1].call.oi, 30);
  services.state.fail = url => (url.pathname.includes('chain') ? new Response('{}', { status: 500 }) : null);
  time.set('2026-12-22 11:09'); assert.match((await app.options.chain(NIFTY, 20261229)).stale, /500/, 'the last chain stays, and says so');
  const futures = app.options.futures(); assert.deepEqual(futures.rows.map(row => row.name).sort(), ['AAA', 'NIFTY']); assert.equal(futures.rows[0].reading, null);
});

test('timetable: a missed job runs once at the next start, a failed one is tried again', async t => {
  const places = tempFolder(), time = handClock('2026-12-22 19:30'), store = createStore(places.database, { now: time.now }), clock = createClock({ now: time.now });
  t.after(() => store.close());
  let runs = 0, broken = true, tries = 0;
  const jobs = createJobs({ store, clock, jobs: [
    { id: 'a', label: 'A', at: ['18:45'], days: 'trading', run: () => { runs += 1; return 'done'; } },
    { id: 'b', label: 'B', at: ['19:00'], days: 'all', run: () => { tries += 1; if (broken) throw new Error('no answer'); } },
    { id: 'c', label: 'C', at: ['19:00'], days: 'all', ready: () => false, run: () => assert.fail('not ready') }] });
  await jobs.check(); await jobs.check(); assert.equal(runs, 1); assert.equal(tries, 1);
  assert.equal(jobs.list()[1].last.note, 'no answer');
  time.set('2026-12-22 19:36'); await jobs.check(); assert.equal(tries, 2, 'after five minutes');
  time.set('2026-12-22 19:40'); await jobs.check(); assert.equal(tries, 2); broken = false;
  time.set('2026-12-22 19:47'); await jobs.check(); assert.equal(tries, 3); await jobs.check(); assert.equal(tries, 3);
  time.set('2026-12-25 20:00'); await jobs.check(); assert.equal(runs, 2, 'three days off, one catch-up run');
  assert.equal(jobs.nextDue({ at: ['18:45'], days: 'trading' }), at('2026-12-28 18:45'));
});

function streaming(t, moment = '2026-12-22 10:00') {
  const places = tempFolder(), time = handClock(moment), store = createStore(places.database, { now: time.now }), clock = createClock({ now: time.now }), { Socket, sockets } = fakeSocket();
  let state = 'ready';
  const tokens = { read: () => (state === 'ready' ? TOKEN : ''), status: () => ({ state }) };
  const live = createLive({ clock, store, tokens, upstox: { feedAddress: async () => 'wss://feed.upstox.com/x' }, health: { ok() {}, failed() {} }, WebSocketImpl: Socket, setTimer: time.setTimer, clearTimer: time.clearTimer, random: () => 0.5 });
  t.after(() => { live.stop(); store.close(); });
  return { live, time, store, sockets, setToken: value => { state = value; } };
}
const tick = (ltp, when) => testMessage({ type: 1, feeds: { [AAA]: { fullFeed: { marketFF: { ltpc: { ltp, ltt: at(when), cp: 100 }, marketOHLC: { ohlc: [{ interval: 'I1', open: 100, high: 102, low: 99, close: ltp, vol: 50, ts: at(when) }] }, vtt: 500 } } } }, currentTs: at(when) });
test('stream: prices reach the screen within a second, and only those it follows', async t => {
  const { live, time, store, sockets } = streaming(t), events = [];
  live.addScreen('screen-1', (type, body) => events.push([type, body, time.now()])); live.follow('screen-1', [AAA, 'FX|OMR/INR']); live.start();
  await time.pass(200); sockets[0].open();
  assert.deepEqual(sockets[0].sent.map(item => [item.method, item.data.mode, item.data.instrumentKeys]), [['sub', 'full', [AAA]]]);
  const sent = time.now(); sockets[0].receive(tick(101, '2026-12-22 10:00')); live.put(BBB, { ltp: 1 }, 'board');
  await time.pass(1_000);
  const prices = events.filter(([type]) => type === 'prices');
  assert.equal(prices.length, 1); assert.deepEqual(prices[0][1].map(row => [row.key, row.ltp, row.prev]), [[AAA, 101, 100]]); assert.ok(prices[0][2] - sent <= 1_000);
  await time.pass(11_000); assert.equal(store.minutes(AAA, 0).length, 1, 'one-minute bars are kept');
  live.put(AAA, { ltp: 90, t: at('2026-12-22 09:50') }, 'board'); assert.equal(live.get(AAA).ltp, 101, 'an older price never replaces a newer one');
  live.follow('screen-1', [BBB]); await time.pass(100); assert.deepEqual(sockets[0].sent.slice(1).map(item => [item.method, item.data.instrumentKeys]), [['unsub', [AAA]], ['sub', [BBB]]]);
});
test('stream: comes back by itself after a drop, a silence and a night, and stops for a refused token', async t => {
  const { live, time, sockets, setToken } = streaming(t, '2026-12-22 15:00');
  live.keep('lists', [AAA]); live.start(); await time.pass(200); sockets[0].open(); assert.equal(live.status().stream.state, 'live');
  sockets[0].close(); assert.equal(live.status().stream.state, 'reconnecting');
  await time.pass(1_500); assert.equal(sockets.length, 2); sockets[1].open(); assert.equal(sockets[1].sent[0].method, 'sub', 'it follows the same symbols again');
  await time.pass(70_000); assert.ok(sockets.length >= 3, 'a silent stream is replaced'); sockets.at(-1).open();
  time.set('2026-12-22 23:40'); await time.pass(11_000); assert.equal(live.status().stream.state, 'resting');
  const night = sockets.length; await time.pass(3_600_000); assert.equal(sockets.length, night, 'no attempts at night');
  time.set('2026-12-23 09:00'); await time.pass(11_000); assert.equal(sockets.length, night + 1);
  setToken('refused'); sockets.at(-1).close(); await time.pass(60_000); assert.equal(sockets.length, night + 1); assert.match(live.status().stream.message, /token/);
});

test('funds: the whole list each day, history only for funds that are used', async t => {
  const { app, services } = await program(t, '2026-12-22 22:00');
  assert.match(await app.funds.refreshAll(), /^5,200 funds/);
  assert.deepEqual((await app.funds.history(7)).map(row => row.day), [20261218, 20261221]);
  const asked = services.calls.length; await app.funds.history(7); assert.equal(services.calls.length, asked);
  assert.deepEqual([app.live.get('FUND|7').ltp, app.live.get('FUND|7').prev], [50, 49]);
  assert.deepEqual((await app.history.days('FUND|7')).map(row => row.c), [49, 50]);
});
