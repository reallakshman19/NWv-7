/** What must survive: a full disk, a lost network, an ended token, a sleeping PC, a crash and a new PC. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApi } from '../server/api.mjs';
import { createApp } from '../server/app.mjs';
import { createTokenBox } from '../server/auth.mjs';
import { createClock } from '../server/clock.mjs';
import { createHealth } from '../server/health.mjs';
import { createLive, testMessage } from '../server/live.mjs';
import { createStore } from '../server/store.mjs';
import { createWorld } from '../server/sources/world.mjs';
import { at, fakeSocket, handClock, tempFolder } from './helpers.mjs';
import { madeUpMarket } from './madeUpMarket.mjs';
import { program } from './program.mjs';

const INFY = 'NSE_EQ|INE009A01021', RELIANCE = 'NSE_EQ|INE002A01018', NIFTY = 'NSE_INDEX|Nifty 50';
/** SQLite's own limit gives the same error as a disk with nothing left. */
const fillDisk = store => { store.all('PRAGMA wal_checkpoint(TRUNCATE)'); store.all('PRAGMA max_page_count=1'); store.all('PRAGMA journal_size_limit=0'); };
const freeDisk = store => store.all('PRAGMA max_page_count=1000000000');
/** Large rows first, then small ones, until not even a word fits. */
const fillUp = store => { let id = 0; for (const size of [3_000, 300, 20, 1]) { const text = 'x'.repeat(size); for (let count = 0; ; count += 1) { assert.ok(count < 20_000, 'the disk never filled'); try { store.putDoc('filler', 'f' + (id += 1), { text }); } catch { break; } } } };

/** Adds rows to one table until its last page has no room either. */
const stuff = (store, row) => { for (let count = 1; count < 5_000; count += 1) { try { row(count); } catch { return; } } assert.fail('the table never filled'); };
/** The stream and nothing else, on a clock moved by hand. */
async function streamAlone(t, start) {
  const time = handClock(start), places = tempFolder(), { Socket, sockets } = fakeSocket(), store = createStore(places.database, { now: time.now }), clock = createClock({ now: time.now });
  const live = createLive({ clock, store, health: createHealth({ store, clock }), upstox: { feedAddress: async () => 'wss://stream.upstox.com/made-up' }, tokens: { read: () => 'x', status: () => ({ state: 'ready' }) }, WebSocketImpl: Socket, setTimer: time.setTimer, clearTimer: time.clearTimer, random: () => 0.5 });
  t.after(() => { live.stop(); store.close(); }); return { time, store, live, sockets };
}

test('a full disk: prices, scans, options and alerts go on, and the reader is told why nothing is kept', async t => {
  const { app, ask, later, market, calls } = await program(t), { store, live } = app, told = [];
  await ask('/alerts/a1', { scope: 'symbol', target: INFY, rule: 'PRICE > 99999', repeat: 'once' }, 'PUT');
  live.addScreen('screen-one', (type, body) => told.push([type, body]));
  store.run("DELETE FROM jobs WHERE id='nav'"); fillDisk(store); fillUp(store);
  stuff(store, count => store.run('INSERT INTO jobs VALUES (?,?,?,?,?)', 'filler' + count, 1, 1, 1, '')); stuff(store, () => store.run("INSERT INTO alert_log (rule,t,title,detail) VALUES ('',1,'','')"));
  await assert.rejects(ask('/docs/note/n1', { text: 'x'.repeat(9_000) }, 'PUT'), error => error.status === 507 && /disk is full/.test(error.message));
  assert.equal((await ask('/state')).room.full, true); assert.ok((await ask('/state')).room.free > 0);
  later(60_000); await app.runBoard(true); assert.ok((await ask('/scan', { rule: 'PRICE > 0' })).found > 100);
  const expiry = (await ask('/options/expiries?key=' + encodeURIComponent(NIFTY)))[0]; assert.ok((await ask(`/options/chain?key=${encodeURIComponent(NIFTY)}&expiry=${expiry}`)).strikes.length > 20);
  live.put(INFY, { ltp: 100_000 }, 'stream'); await new Promise(resolve => setTimeout(resolve, 320));
  const alert = told.find(([type]) => type === 'alert'); assert.ok(alert, 'the message still comes'); assert.equal(app.alerts.list()[0].on, false, 'and only once');
  // Writes that happen on a timer must not take the program down, and jobs must not run in a circle.
  await app.jobs.runNow('nav'); const runs = calls('/mf/latest'); await app.jobs.check(); await app.jobs.check(); assert.equal(calls('/mf/latest'), runs, 'a job whose result could not be written is not repeated');
  assert.ok(market.asked.length > 0); await assert.rejects(ask('/backup', {}), /disk is full|full/i); assert.ok(!fs.readdirSync(app.paths.home, { recursive: true }).some(name => name.endsWith('.part')));
  freeDisk(store); await ask('/docs/note/n1', { text: 'kept' }, 'PUT'); assert.equal((await ask('/state')).room.full, false); assert.equal(store.get('PRAGMA integrity_check').integrity_check, 'ok');
});
test('a full disk: currency and headlines are still shown', async t => {
  const { app } = await program(t), refuse = () => { throw new Error('The disk is full'); }, value = { at: app.clock.now(), coins: { BTC: { usd: 1 } } };
  const world = createWorld({ store: { ...app.store, putDoc: refuse, putSeries: refuse, together: refuse }, clock: app.clock, health: app.health, describe: id => (id === 'crypto' ? { sources: [{ id: 'one', label: 'One', load: async () => value }], asOf: () => value.at, nextDue: () => Infinity } : null) });
  world.start(); for (let wait = 0; wait < 100 && !world.value('crypto'); wait += 1) await new Promise(resolve => setTimeout(resolve, 20)); await new Promise(resolve => setTimeout(resolve, 100)); world.stop(); assert.equal(world.value('crypto').coins.BTC.usd, 1);
});
test('no network: the last figures stay, the page says so, and it goes on when the network is back', async t => {
  const { app, ask, later, market } = await program(t); await ask('/bars?key=' + encodeURIComponent(INFY) + '&size=D'); const price = app.live.get(RELIANCE).ltp;
  market.fault.reply = () => { throw new TypeError('fetch failed'); };
  later(10 * 60_000); await assert.rejects(app.runBoard(true), /Could not connect/); assert.equal(app.live.get(RELIANCE).ltp, price); assert.ok((await ask('/scan', { rule: 'PRICE > 0' })).found > 100);
  assert.ok((await ask('/bars?key=' + encodeURIComponent(INFY) + '&size=D')).rows.length > 100, 'held history still opens'); assert.ok((await ask('/state')).sources.length > 0);
  await app.jobs.runNow('nav'); const failed = app.jobs.list().find(job => job.id === 'nav'); assert.equal(failed.last.ok, false); assert.match(failed.last.note, /Could not connect/);
  market.fault.reply = null; later(6 * 60_000); await app.runBoard(true); assert.notEqual(app.board.info().at, null); await app.jobs.check(); assert.equal(app.jobs.list().find(job => job.id === 'nav').last.ok, true, 'the failed job is tried again');
});
test('an ended or refused token: scans go on with NSE\'s feed, and the page asks for a new one', async t => {
  const { app, ask, later, market } = await program(t); await app.runBoard(true); assert.equal(app.board.info().source, 'Upstox');
  market.fault.reply = url => (url.hostname === 'api.upstox.com' && !url.pathname.startsWith('/v3/historical') ? new Response(JSON.stringify({ status: 'error', errors: [{ message: 'Invalid token' }] }), { status: 401 }) : null);
  later(60_000); await app.runBoard(true).catch(() => {}); assert.equal((await ask('/state')).token.state, 'refused'); await app.runBoard(true); assert.match(app.board.info().source, /NSE/); assert.ok((await ask('/scan', { rule: 'PRICE > 0' })).found > 100);
  await assert.rejects(ask(`/options/chain?key=${encodeURIComponent(NIFTY)}&expiry=20261229`), /token/i); const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const short = `${part({ alg: 'none' })}.${part({ exp: Math.floor(app.clock.now() / 1000) + 86_400 })}.made-up-signature`; app.tokens.save(short); assert.equal(app.tokens.status().state, 'ready'); assert.equal(app.tokens.status().renewSoon, true); later(2 * 86_400_000); assert.equal(app.tokens.status().state, 'expired'); assert.equal(app.tokens.read(), '');
});
test('the PC sleeps through a night: the next morning starts by itself and nothing is counted twice', async t => {
  const { app, ask, later, calls } = await program(t); await ask('/alerts/a1', { scope: 'symbol', target: INFY, rule: 'CHANGE > -90', repeat: 'daily' }, 'PUT'); await app.jobs.check(); const before = calls('/mf/latest');
  later(22 * 3_600_000); assert.equal(app.clock.today(), '2026-12-23'); await app.jobs.check(); assert.equal(calls('/mf/latest'), before + 1, 'one missed night, one run'); await app.jobs.check(); assert.equal(calls('/mf/latest'), before + 1);
  await app.runBoard(true); assert.equal((await ask('/alerts')).log.length, 0, 'a rule that was true all along is not news');
});
test('a price stream left behind by sleep is replaced, in the evening too', async t => {
  const { time, live, sockets } = await streamAlone(t, '2026-12-22 20:00'); live.keep('lists', ['MCX_FO|1']); live.start(); await time.pass(200); sockets[0].open(); await time.pass(60_000); assert.equal(sockets.length, 1, 'a quiet evening is no reason to reconnect');
  time.set('2026-12-22 20:04'); await time.pass(12_000); assert.equal(sockets.length, 2, 'after sleep the stream is new'); sockets[1].open(); await time.pass(6 * 60_000); assert.equal(sockets.length, 3, 'and five silent minutes replace it as well');
});
test('one-minute bars wait for room on a full disk, and are written once there is some', async t => {
  const { time, store, live, sockets } = await streamAlone(t, '2026-12-22 10:00'); live.keep('lists', [INFY]); live.start(); await time.pass(200); sockets[0].open();
  const bar = minute => testMessage({ type: 1, currentTs: time.now(), feeds: { [INFY]: { fullFeed: { marketFF: { ltpc: { ltp: 101, ltt: time.now(), cp: 100 }, marketOHLC: { ohlc: [{ interval: 'I1', open: 100, high: 102, low: 99, close: 101, vol: 10, ts: at('2026-12-22 ' + minute) }] } } } } } });
  fillDisk(store); fillUp(store); stuff(store, minute => store.putMinutes('FILLER', [[minute, 1, 1, 1, 1, 1, 0]]));
  sockets[0].receive(bar('09:59')); await time.pass(11_000); assert.equal(store.minutes(INFY, 0).length, 0); sockets[0].receive(bar('10:00')); await time.pass(11_000);
  freeDisk(store); await time.pass(11_000); assert.equal(store.minutes(INFY, 0).length, 2);
});
test('killed in the middle of writing: the data opens, and no batch is half there', async t => {
  const places = tempFolder(), work = `import { createStore } from ${JSON.stringify(new URL('../server/store.mjs', import.meta.url).href)}; const store = createStore(process.argv[1]); let batch = 0; for (;;) { batch += 1; store.together(() => { for (let row = 0; row < 50; row += 1) store.putDoc('batch', batch + '-' + row, { batch }); }); if (batch === 40) process.stdout.write('going'); }`;
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', work, places.database], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(resolve => child.stdout.once('data', resolve)); const gone = new Promise(resolve => child.once('exit', resolve)); child.kill('SIGKILL'); await gone;
  const store = createStore(places.database); t.after(() => store.close()); assert.equal(store.get('PRAGMA integrity_check').integrity_check, 'ok');
  const batches = store.all("SELECT json_extract(json,'$.batch') AS batch, COUNT(*) AS rows FROM docs WHERE kind='batch' GROUP BY batch"); assert.ok(batches.length >= 40); assert.ok(batches.every(row => row.rows === 50));
});
test('stopped and started again: the same lists, prices, alerts and jobs', async t => {
  const places = tempFolder(); let time = at('2026-12-22 11:00'); const now = () => time, token = 'made-up-token-for-tests-0123456789', tokens = createTokenBox({ folder: places.secrets, now }); tokens.save(token);
  const market = madeUpMarket({ token, now }), start = () => createApp({ paths: places, tokens, now, fetchImpl: market.fetchImpl, WebSocketImpl: class { close() {} send() {} }, makeWorld: market.makeWorld, wait: (work, ms) => { time += ms; setImmediate(work); } });
  const first = start(); await first.symbols.refresh(); await first.board.pull(); const api = createApi(first); await api.answer('POST', '/trades', new URLSearchParams(), { kind: 'buy', key: INFY, day: '2026-02-03', qty: 10, price: 1500, account: 'Main' }); await api.answer('PUT', '/alerts/a1', new URLSearchParams(), { scope: 'symbol', target: INFY, rule: 'PRICE > 1', repeat: 'once' }); await first.jobs.check(); const asked = market.asked.length, price = first.live.get(INFY).ltp, count = first.symbols.count(); await first.stop();
  time += 60_000; const second = start(); t.after(() => second.stop()); assert.equal(second.symbols.count(), count); assert.equal(second.live.get(INFY).ltp, price); assert.equal(second.portfolio.overview().holdings[0].qty, 10); await second.jobs.check(); assert.ok(market.asked.length - asked < 20, 'what was fetched is not fetched again'); assert.equal(second.alerts.log().length, 0);
});
test('without a token the indices and my own shares come first, and each part shows as it comes', async t => {
  const { app, calls } = await program(t, { token: null, pull: false }), seen = [], board = app.nse.board; app.live.keep('list', [app.symbols.bySymbol('INFY').key]); app.keepLists?.();
  app.nse.board = (take, wanted) => { assert.ok(wanted.includes('INFY')); assert.ok(app.live.get('NSE_INDEX|Nifty 50')?.ltp); return board(rows => { take(rows); seen.push(rows.map(row => row.symbol)); if (rows.some(row => row.symbol === 'INFY')) assert.ok(app.live.get(app.symbols.bySymbol('INFY').key)?.ltp); }, wanted); };
  await app.runBoard(true); assert.equal(seen.length, 36); assert.equal(new Set(seen.flat()).size, seen.flat().length); assert.ok(seen.findIndex(part => part.includes('INFY')) < 6); assert.ok(app.board.info().at); assert.ok(calls('') >= 37);
});
test('without a token, what NSE\'s feed lacks gets its price from bars, and the last close before the first bar', async t => {
  const { app, market, later } = await program(t, { token: null, pull: false }), key = app.symbols.search('GOLD', 20).find(row => row.key.startsWith('MCX_'))?.key; assert.ok(key); app.live.keep('list', [key]); assert.equal(app.store.days(key, 1).length, 0);
  market.fault.reply = url => (url.pathname.includes('/intraday/') ? new Response(JSON.stringify({ status: 'success', data: { candles: [] } })) : null);
  await app.runBoard(true); const early = app.live.get(key), closes = app.store.days(key, 2); assert.deepEqual([early.ltp, early.prev], [closes[1].c, closes[0].c]); assert.equal(early.t, Date.parse('2026-12-21T15:30:00+05:30'));
  market.fault.reply = null; later(10 * 60_000); await app.runBoard(true); const quote = app.live.get(key); assert.equal(quote.prev, closes[1].c); assert.ok(quote.t > early.t && quote.t <= app.clock.now() + 60_000); assert.ok(quote.l <= quote.ltp && quote.ltp <= quote.h);
});
test('a new PC started in the evening gets the newest close, once', async t => {
  const { app, later, calls } = await program(t, { pull: false }); later(9 * 3_600_000); assert.equal(app.clock.session().phase, 'closed'); assert.equal(app.board.info().at, null);
  await app.runBoard(); assert.ok(app.board.info().at); const asked = calls('/v3/market-quote/quotes'); later(10 * 60_000); await app.runBoard(); assert.equal(calls('/v3/market-quote/quotes'), asked);
});
test('a backup opens on an empty PC with the same totals', async t => {
  const old = await program(t); for (const [key, day, qty, price] of [[INFY, '2024-02-05', 40, 1200.5], [RELIANCE, '2025-06-10', 15, 1100]]) await old.ask('/trades', { kind: 'buy', key, day, qty, price, charges: 11.5, account: 'Main' });
  await old.ask('/trades', { kind: 'sell', key: INFY, day: '2025-09-01', qty: 12, price: 1600, charges: 9, account: 'Main' }); await old.ask('/docs/list/mine', { name: 'Mine', keys: [INFY] }, 'PUT'); await old.ask('/alerts/a1', { scope: 'symbol', target: INFY, rule: 'PRICE > 99999', repeat: 'once' }, 'PUT'); await old.ask('/backup', {});
  const fresh = await program(t), name = fs.readdirSync(old.app.paths.backups).find(file => file.endsWith('.sqlite')); fs.mkdirSync(fresh.app.paths.backups, { recursive: true }); fs.copyFileSync(path.join(old.app.paths.backups, name), path.join(fresh.app.paths.backups, name));
  await fresh.ask('/restore', { name }); const totals = async side => { const { totals: all, holdings } = await side.ask('/portfolio'); return [all, holdings.map(row => [row.key, row.qty, row.paid, row.value])]; };
  assert.deepEqual(await totals(fresh), await totals(old)); assert.deepEqual((await fresh.ask('/portfolio/tax')).sold, (await old.ask('/portfolio/tax')).sold); assert.equal((await fresh.ask('/docs/list/mine')).name, 'Mine'); assert.equal((await fresh.ask('/alerts')).rules.length, 1);
  // A damaged copy changes nothing.
  fs.writeFileSync(path.join(fresh.app.paths.backups, 'market-b-2026-12-01.sqlite'), 'not a database'); await assert.rejects(fresh.ask('/restore', { name: 'market-b-2026-12-01.sqlite' })); assert.deepEqual(await totals(fresh), await totals(old));
});
/** Something on the port that is busy at first and then answers with this number. */
async function onPort(t, answer, busy) {
  const code = `require('node:http').createServer((_, reply) => { reply.statusCode = ${answer}; reply.end('{}'); }).listen(0, '127.0.0.1', function () { require('node:fs').writeSync(1, this.address().port + '\\n'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${busy}); });`;
  const child = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'inherit'] }); t.after(() => child.kill('SIGKILL'));
  return new Promise(resolve => { child.stdout.once('data', text => resolve(Number(text))); });
}
function startOn(t, port, home) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL('../server/index.mjs', import.meta.url)), '--no-browser'], { env: { ...process.env, MARKET_B_HOME: home, MARKET_B_PORT: String(port) } }); t.after(() => child.kill('SIGKILL'));
  let text = ''; for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', more => { text += more; });
  return new Promise(resolve => { child.on('exit', code => resolve({ code, text })); });
}
test('a second start waits for a busy program and opens its page, and another program on the port is named as such', async t => {
  const { home, secrets } = tempFolder(), link = 'http://127.0.0.1/open?key=made-up'; fs.mkdirSync(secrets); fs.writeFileSync(path.join(secrets, 'open-link'), link);
  const [mine, other] = await Promise.all([onPort(t, 401, 4_000).then(port => startOn(t, port, home)), onPort(t, 200, 0).then(port => startOn(t, port, tempFolder().home))]);
  assert.equal(mine.code, 0); assert.match(mine.text, /is busy[\s\S]*is already running/); assert.ok(mine.text.includes(link));
  assert.equal(other.code, 1); assert.match(other.text, /Another program is using port/); assert.ok(!/is busy/.test(other.text));
});
test('a crash is written down and ends in a restart, and every start after it opens no second page', () => {
  const start = fs.readFileSync(fileURLToPath(new URL('../server/index.mjs', import.meta.url)), 'utf8'), batch = fs.readFileSync(fileURLToPath(new URL('../../run_market_b.bat', import.meta.url)), 'utf8');
  assert.match(start, /START_AGAIN = 70/); assert.match(start, /uncaughtException/); assert.match(batch, /%errorlevel% equ 70/); assert.match(batch, /--again/);
});
