import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { createApi } from '../server/api.mjs';
import { createApp } from '../server/app.mjs';
import { createAuth, createTokenBox } from '../server/auth.mjs';
import { createServer, listen } from '../server/server.mjs';
import { fakeServices, fakeSocket, handClock, NSE_FILE, quietWorld, SHARES, tempFolder } from './helpers.mjs';

const TOKEN = 'made-up-token-for-tests-0123456789', AAA = SHARES[0].instrument_key, NIFTY = 'NSE_INDEX|Nifty 50';

async function running(t) {
  const places = tempFolder(t), time = handClock('2026-12-22 11:00'), services = fakeServices({ token: TOKEN }), lines = [];
  services.state.symbols = [...NSE_FILE, ...Array.from({ length: 5_000 }, (_, index) => ({ segment: 'NSE_FO', name: 'OLD', instrument_type: 'CE', instrument_key: 'NSE_FO|old' + index, underlying_key: 'x', expiry: 1, strike_price: 1, trading_symbol: 'OLD' }))];
  services.state.quotes = new Map([[AAA, { last_price: 150, prev_close_price: 100, ohlc: { open: 100, high: 150, low: 99 }, volume: 5, last_trade_time: String(time.now()) }]]);
  const tokens = createTokenBox({ folder: places.secrets, now: time.now }), log = line => lines.push(tokens.hide(line));
  const app = createApp({ paths: places, tokens, now: time.now, fetchImpl: services.fetchImpl, WebSocketImpl: fakeSocket().Socket, makeWorld: quietWorld, wait: time.jump, log });
  await app.symbols.refresh();
  const site = path.join(places.home, 'site'); fs.mkdirSync(path.join(site, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(site, 'index.html'), '<!doctype html>page'); fs.writeFileSync(path.join(site, 'assets', 'a.js'), '1'); fs.writeFileSync(path.join(places.home, 'outside.txt'), 'secret');
  // The port is only known after listening, and the address check needs it.
  let auth = null;
  const box = { hostOk: (...all) => auth.hostOk(...all), fromHere: (...all) => auth.fromHere(...all), signedIn: (...all) => auth.signedIn(...all), takeLaunchKey: (...all) => auth.takeLaunchKey(...all), cookie: () => auth.cookie() };
  const server = createServer({ app, api: createApi(app), auth: box, site, log }), port = await listen(server, 0);
  auth = createAuth({ folder: places.secrets, port });
  t.after(async () => { server.close(); server.closeAllConnections(); await app.stop(); });
  const cookie = auth.cookie().split(';')[0], base = `http://127.0.0.1:${port}`;
  const raw = (route, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const request = http.request(base + route, { method, headers }, response => { const chunks = []; response.on('data', chunk => chunks.push(chunk)); response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text: Buffer.concat(chunks).toString() })); });
    request.on('error', reject); request.end(body);
  });
  const ask = async (method, route, body) => { const reply = await raw('/api/mb/v1' + route, { method, headers: { cookie, 'x-market-b': '1', origin: base }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: reply.status, body: JSON.parse(reply.text) }; };
  return { app, auth, ask, raw, base, cookie, places, lines, services, time, port };
}

test('strangers are refused, whichever way they come', async t => {
  const { raw, cookie, base, auth, port } = await running(t), state = '/api/mb/v1/state';
  assert.equal((await raw(state)).status, 401);
  assert.equal((await raw(state, { headers: { cookie } })).status, 200);
  assert.equal((await raw(state, { headers: { cookie, host: 'evil.example' } })).status, 403);
  assert.equal((await raw(state, { headers: { cookie, origin: 'https://evil.example' } })).status, 403);
  assert.equal((await raw(state, { headers: { cookie, 'sec-fetch-site': 'cross-site' } })).status, 403);
  assert.equal((await raw('/api/mb/v1/token', { method: 'DELETE', headers: { cookie } })).status, 403, 'a change needs the page\'s own header');
  const page = await raw('/'); assert.equal(page.status, 200); assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/); assert.equal(page.headers['set-cookie'], undefined);
  assert.equal(page.headers['access-control-allow-origin'], undefined);
  for (const route of ['/../outside.txt', '/..%2foutside.txt', '/%2e%2e/outside.txt', '/assets/..%2f..%2foutside.txt', '/%E0%A4%A']) { const reply = await raw(route); assert.notEqual(reply.status, 200, route); assert.ok(!reply.text.includes('secret')); }
  const opened = await raw(auth.launchPath().replace(/^/, '')); assert.equal(opened.status, 303); assert.equal(opened.headers.location, '/#/market-b'); assert.match(opened.headers['set-cookie'][0], /HttpOnly/);
  assert.equal((await raw('/open?key=guess')).status, 403);
  assert.ok(base.startsWith('http://127.0.0.1:')); assert.ok(port > 0);
});

test('the token never comes back: not in a reply, the log, the database or a backup', async t => {
  const { ask, app, places, lines, services, auth } = await running(t), replies = [];
  const wrong = await ask('PUT', '/token', { token: 'wrong-token-wrong-token-0000' });
  assert.equal(wrong.status, 400); assert.match(wrong.body.error, /refused that token/); assert.equal(app.tokens.status().state, 'missing');
  replies.push(await ask('PUT', '/token', { token: TOKEN }));
  assert.equal(replies[0].status, 200); assert.equal(replies[0].body.state, 'ready');
  services.state.fail = url => (url.pathname.includes('chain') ? new Response(JSON.stringify({ errors: [{ message: 'bad ' + TOKEN }] }), { status: 400 }) : null);
  for (const route of ['/state', '/data', '/docs/settings', '/scans', '/alerts', `/options/chain?key=${encodeURIComponent(NIFTY)}&expiry=20261229`]) replies.push(await ask('GET', route));
  replies.push(await ask('POST', '/backup', {}));
  app.live.saveBook(); app.health.save();
  assert.ok(!JSON.stringify(replies).includes(TOKEN)); assert.ok(!lines.join('\n').includes(TOKEN));
  const files = fs.readdirSync(places.home, { recursive: true }).map(name => path.join(places.home, name)).filter(name => fs.statSync(name).isFile());
  assert.deepEqual(files.filter(name => fs.readFileSync(name).includes(TOKEN)).map(name => path.basename(name)), ['upstox-token']);
  assert.ok(files.some(name => name.endsWith('.sqlite')));
  const elsewhere = services.calls.filter(call => call.auth && new URL(call.url).hostname !== 'api.upstox.com'); assert.deepEqual(elsewhere, []);
  assert.ok(services.calls.filter(call => call.url.includes('historical-candle')).every(call => !call.auth), 'price history is asked for without the token');
  assert.ok(auth);
});

test('the page can search, scan, keep things and read them back', async t => {
  const { ask } = await running(t);
  await ask('PUT', '/token', { token: TOKEN });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal((await ask('GET', '/search?q=aaa')).body[0].key, AAA);
  const scan = await ask('POST', '/scan', { rule: 'CHANGE > 10', columns: ['PRICE', 'CHANGE'], sort: 'CHANGE' }); assert.deepEqual(scan.body.rows.map(row => [row.symbol, ...row.values]), [['AAA', 150, 50]]);
  assert.deepEqual((await ask('POST', '/rule', { rule: 'PRICE >' })).body, { ok: false, message: 'The rule stops too early', at: 7 });
  assert.equal((await ask('POST', '/rule', { rule: 'PRICE > SMA20' })).body.ok, true);
  assert.equal((await ask('PUT', '/docs/list/mine', { name: 'Mine', keys: [AAA, AAA, NIFTY] })).body.keys.length, 2);
  assert.equal((await ask('PUT', '/docs/list/mine', { name: 'x', keys: ['<script>'] })).status, 400);
  assert.equal((await ask('PUT', '/docs/scan/s1', { name: 'S', rule: 'process.exit()' })).status, 400);
  assert.equal((await ask('PUT', '/docs/trades/s1', {})).status, 404); assert.equal((await ask('PUT', '/docs/list/..%2Fx', { keys: [] })).status, 400);
  assert.equal((await ask('GET', '/docs/list')).body.length, 2);
  const about = await ask('POST', '/about', { keys: [AAA, 'FX|OMR/INR'] }); assert.deepEqual(about.body.rows.map(row => row.i.symbol), ['AAA', 'OMR/INR']); assert.equal(about.body.rows[0].q.ltp, 150);
  assert.equal((await ask('PUT', '/alerts/a1', { scope: 'symbol', target: AAA, rule: 'PRICE > 200', repeat: 'once' })).body.on, true);
  assert.equal((await ask('POST', '/alerts/a1/turn', { on: false })).body.on, false);
  assert.equal((await ask('GET', '/alerts')).body.rules.length, 1); assert.equal((await ask('DELETE', '/alerts/a1')).body.gone, true);
  assert.equal((await ask('GET', `/bars?key=${encodeURIComponent(AAA)}`)).body.rows.at(-1).c, 150);
  assert.equal((await ask('GET', `/bars?key=${encodeURIComponent(AAA)}&size=5&days=1`)).body.rows.length > 0, true);
  assert.equal((await ask('GET', `/levels?key=${encodeURIComponent(AAA)}`)).body.pivots.p > 0, true);
  assert.equal((await ask('GET', '/nothing')).status, 404); assert.equal((await ask('POST', '/jobs/none/run', {})).status, 404);
  const { body } = await ask('POST', '/backup', {}); await ask('DELETE', '/docs/list/mine'); assert.equal((await ask('GET', '/docs/list')).body.length, 1);
  assert.equal((await ask('POST', '/restore', { name: body.backups[0].name })).status, 200); assert.equal((await ask('GET', '/docs/list')).body.length, 2);
  assert.equal((await ask('POST', '/restore', { name: '../../etc/passwd' })).status, 404);
});

test('live prices arrive on the page\'s own line', async t => {
  const { ask, base, cookie, app, time } = await running(t);
  assert.equal((await ask('POST', '/follow', { screen: 'screen-one', keys: [AAA] })).status, 409, 'the line must be open first');
  const events = [];
  const request = http.get(base + '/api/mb/v1/stream?client=screen-one', { headers: { cookie } }, response => response.on('data', chunk => events.push(chunk.toString())));
  t.after(() => request.destroy());
  const until = async check => { for (let turn = 0; turn < 100; turn += 1) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 20)); } assert.fail('nothing arrived'); };
  await until(() => events.join('').includes('event: status'));
  assert.equal((await ask('POST', '/follow', { screen: 'screen-one', keys: [AAA] })).status, 200);
  const started = Date.now(); app.live.put(AAA, { ltp: 123.45, t: time.now() }, 'stream');
  await until(() => events.join('').includes('123.45')); assert.ok(Date.now() - started < 1_000);
  request.destroy(); await until(() => app.live.screens() === 0);
});
