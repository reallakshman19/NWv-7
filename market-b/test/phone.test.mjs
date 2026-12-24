import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createApi } from '../server/api.mjs';
import { createApp } from '../server/app.mjs';
import { createTokenBox } from '../server/auth.mjs';
import { createClock } from '../server/clock.mjs';
import { createPhone, DAY_LIMIT } from '../server/phone.mjs';
import { fakeServices, fakeSocket, handClock, NSE_FILE, quietWorld, SHARES, tempFolder } from './helpers.mjs';

const AAA = SHARES[0].instrument_key;
/** A phone with a stand-in for ntfy.sh. `answer` decides how that replies. */
function phoneAt(start = '2026-12-22 11:00', places = tempFolder()) {
  const time = handClock(start), clock = createClock({ now: time.now, holidays: () => new Map() }), sent = [], lines = [], net = { answer: () => new Response('{}') };
  const fetchImpl = async (url, options) => { sent.push({ url, ...JSON.parse(options.body), headers: options.headers, t: time.now() }); return net.answer(); };
  const make = () => createPhone({ folder: places.secrets, clock, fetchImpl, wait: time.setTimer, log: line => lines.push(line) });
  const event = (title, more = {}) => ({ t: time.now(), title, detail: 'AAA 111.00 (+11.0%)', sound: true, phone: true, ...more });
  return { phone: make(), again: make, time, sent, lines, net, event, places };
}

test('nothing leaves until phone alerts are turned on', async () => {
  const { phone, time, sent, event } = phoneAt();
  phone.tell(event('One')); await time.pass(60_000);
  assert.equal(sent.length, 0); assert.deepEqual({ on: phone.status().on, topic: phone.status().topic }, { on: false, topic: '' });
  await assert.rejects(phone.test(), /Turn on phone alerts first/); assert.equal(sent.length, 0);
});

test('an alert goes out at once, and those that follow quickly share one message', async () => {
  const { phone, time, sent, event } = phoneAt(), { topic } = phone.set({ on: true });
  assert.match(topic, /^mb(-[a-z2-9]{5}){4}$/);
  phone.tell(event('First')); await time.settle();
  assert.equal(sent.length, 1); assert.deepEqual([sent[0].url, sent[0].topic, sent[0].title, sent[0].message, sent[0].priority], ['https://ntfy.sh/', topic, 'First', 'AAA 111.00 (+11.0%)', 4]);
  assert.ok(!sent[0].url.includes(topic) && !JSON.stringify(sent[0].headers).includes(topic), 'the name is in the body only');
  for (const name of ['Second', 'Third']) { phone.tell(event(name, { sound: false })); await time.pass(1_000); }
  phone.tell(event('Not for the phone', { phone: false }));
  assert.equal(sent.length, 1); await time.pass(6_000);
  assert.equal(sent.length, 2); assert.equal(sent[1].title, '2 alerts'); assert.match(sent[1].message, /^Second: .*\nThird: /); assert.equal(sent[1].priority, 3);
  assert.equal(phone.status().waiting, 0); assert.equal(phone.status().sent, 2);
});

test('a hundred at once stay inside the size one message may have', async () => {
  const { phone, time, sent, event } = phoneAt(); phone.set({ on: true });
  for (let index = 0; index < 100; index += 1) phone.tell(event(`Alert ${index} ${'₹'.repeat(40)}`));
  await time.settle();
  assert.equal(sent.length, 1); assert.ok(Buffer.byteLength(sent[0].message) < 4_000); assert.match(sent[0].message, /and \d+ more$/);
});

test('without a connection it tries again, says when the alert fired, and gives up after an hour', async () => {
  const { phone, time, sent, lines, net, event } = phoneAt(); phone.set({ on: true });
  net.answer = () => { throw new TypeError('offline'); };
  phone.tell(event('Early')); await time.settle();
  assert.equal(phone.status().waiting, 1); assert.match(phone.status().last.error, /Could not connect/);
  await time.pass(4 * 60_000); net.answer = () => new Response('{}'); await time.pass(5 * 60_000);
  assert.equal(phone.status().waiting, 0); assert.equal(sent.at(-1).message, '11:00 IST: AAA 111.00 (+11.0%)'); assert.equal(phone.status().last.error, null);
  net.answer = () => new Response('', { status: 503 }); const before = sent.length;
  phone.tell(event('Lost')); await time.pass(70 * 60_000);
  assert.equal(phone.status().waiting, 0); assert.ok(sent.length - before < 20, 'it does not hammer the service'); assert.match(lines.join(), /1 alerts did not reach the phone within an hour/);
});

test('a refused message is not sent again, and the day has a limit', async () => {
  const { phone, time, sent, net, event } = phoneAt(); phone.set({ on: true });
  net.answer = () => new Response('', { status: 400 }); phone.tell(event('Bad')); await time.pass(60_000);
  assert.equal(sent.length, 1); assert.match(phone.status().last.error, /refused the message/);
  net.answer = () => new Response('{}');
  for (let index = 0; index < DAY_LIMIT + 5; index += 1) { phone.tell(event('Again')); await time.pass(7_000); }
  assert.equal(phone.status().sent, DAY_LIMIT); assert.equal(sent.length, DAY_LIMIT + 1); assert.match(phone.status().last.error, /used up/);
  time.set('2026-12-23 10:00'); phone.tell(event('New day')); await time.settle();
  assert.equal(phone.status().sent, 1);
});

test('the short form names no symbol, a new name replaces the old one, and both last', async () => {
  const { phone, again, time, sent, event } = phoneAt(), first = phone.set({ on: true, brief: true }).topic;
  phone.tell(event('AAA above 110')); await time.settle();
  assert.ok(!JSON.stringify(sent[0]).includes('AAA')); assert.equal(sent[0].title, 'An alert fired');
  const second = phone.set({ fresh: true }).topic; assert.notEqual(second, first);
  assert.deepEqual([again().status().on, again().status().brief, again().status().topic], [true, true, second]);
  phone.set({ on: false }); await time.pass(60_000); phone.tell(event('Off')); await time.pass(60_000);
  assert.equal(sent.length, 1); assert.equal(phone.set({ on: true }).topic, second, 'turning it on again keeps the name');
});

test('in the whole program: an alert that fires reaches the phone, and the name stays in the private folder', async t => {
  const places = tempFolder(), time = handClock('2026-12-22 11:00'), services = fakeServices(), sent = [], lines = [];
  services.state.symbols = [...NSE_FILE, ...Array.from({ length: 5_000 }, (_, index) => ({ segment: 'NSE_FO', name: 'OLD', instrument_type: 'CE', instrument_key: 'NSE_FO|old' + index, underlying_key: 'x', expiry: 1, strike_price: 1, trading_symbol: 'OLD' }))];
  const fetchImpl = async (url, options) => { if (new URL(url).hostname !== 'ntfy.sh') return services.fetchImpl(url, options); sent.push(JSON.parse(options.body)); return new Response('{}'); };
  const app = createApp({ paths: places, tokens: createTokenBox({ folder: places.secrets, now: time.now }), now: time.now, fetchImpl, WebSocketImpl: fakeSocket().Socket, makeWorld: quietWorld, wait: time.jump, log: line => lines.push(line) });
  t.after(() => app.stop());
  const api = createApi(app), ask = (method, address, body) => api.answer(method, address, new URLSearchParams(), body);
  await app.symbols.refresh();
  const { topic } = await ask('PUT', '/phone', { on: true });
  const price = value => { app.live.put(AAA, { ltp: value, prev: 100, t: time.now() }, 'stream'); app.alerts.onPrices(new Set([AAA])); };
  price(105);
  await ask('PUT', '/alerts/a', { scope: 'symbol', target: AAA, rule: 'PRICE > 110', repeat: 'once' }); await ask('PUT', '/alerts/b', { scope: 'symbol', target: AAA, rule: 'PRICE > 109', repeat: 'once', phone: false });
  price(111); await time.settle();
  assert.deepEqual(sent.map(item => [item.topic, item.title, item.message]), [[topic, 'AAA: PRICE > 110', 'AAA 111.00 (+11.0%)']]);
  await ask('POST', '/phone/test'); assert.equal(sent.at(-1).title, 'Test');
  const replies = JSON.stringify([await ask('GET', '/state'), await ask('GET', '/setup'), await ask('GET', '/data'), await ask('GET', '/alerts')]);
  await ask('POST', '/backup'); app.live.saveBook();
  assert.ok(!replies.includes(topic)); assert.ok(!lines.join('\n').includes(topic));
  const files = fs.readdirSync(places.home, { recursive: true }).map(name => path.join(places.home, name)).filter(name => fs.statSync(name).isFile());
  assert.deepEqual(files.filter(name => fs.readFileSync(name).includes(topic)).map(name => path.relative(places.secrets, name)), ['phone']);
});
