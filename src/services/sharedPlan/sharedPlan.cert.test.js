// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readSites, serveSharedPlan } from '../../../netlify/shared-plan/service.mjs';
import { lockPlan, newPlanCode, openPlanCode, planLink, planLinkInAddress, readPlanCode, showPlanCode, unlockPlan } from './sharedPlanCode.js';
import { FORGET_REMOVED, KEEP_REMOVED, MAX_SHARED_ITEMS, addSharedItem, changeSharedItem, countSharedItems, mergeSharedPlans, newSharedPlan, readSharedPlan, removedSharedItems, sharedPlanGroups, tidySharedPlan } from './sharedPlanDoc.js';
import { CHECK_EVERY, CHECK_RARELY, LEFT_ALONE, SHARED_PLAN_KEY, createSharedPlanStore, nextCheck, sharedPlanUrl } from './sharedPlanStore.js';

const SITE = readSites()[0];
const NOW = Date.parse('2026-12-24T06:00:00Z');
const DAY = '2026-12-28';

// The storage as Netlify describes it: a write succeeds only on the version it names.
function memoryStore() {
  const kept = new Map();
  let edition = 0;
  const put = (key, value) => { const etag = `"v${++edition}"`; kept.set(key, { etag, text: JSON.stringify(value) }); return { modified: true, etag }; };
  return {
    kept,
    async getWithMetadata(key) { const found = kept.get(key); return found ? { etag: found.etag, data: JSON.parse(found.text), metadata: {} } : null; },
    async setJSON(key, value, { onlyIfMatch, onlyIfNew }) {
      if (onlyIfNew ? kept.has(key) : kept.get(key)?.etag !== onlyIfMatch) return { modified: false };
      return put(key, value);
    },
    async list() { return { blobs: [...kept.keys()].map(key => ({ key })) }; },
  };
}
const phoneStorage = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); } }; };

function setup() {
  const store = memoryStore();
  const world = { store, now: NOW, online: true, bodies: [], hook: null };
  const fetcher = async (url, options) => {
    world.bodies.push(options.body);
    if (!world.online) throw new TypeError('Failed to fetch');
    await world.hook?.(JSON.parse(options.body));
    const response = await serveSharedPlan(new Request(url, { method: 'POST', headers: { ...options.headers, origin: SITE }, body: options.body }), { store });
    await world.after?.(JSON.parse(options.body));
    return response;
  };
  world.phone = (storage = phoneStorage()) => Object.assign(createSharedPlanStore({ url: 'https://plan.example/api/shared-plan', storage, fetcher, now: () => ++world.now, pause: async () => {} }), { storage });
  return world;
}
const list = phone => sharedPlanGroups(phone.get().plan).flatMap(({ dateKey, items }) => items.map(item => [dateKey.slice(8), item.title, item.time, item.note].filter(Boolean).join(' ')));
async function family() {
  const world = setup();
  const a = world.phone(), b = world.phone();
  expect(await a.start({ name: 'Family', me: 'Amma' })).toEqual({ ok: true });
  expect(await b.join({ code: planLink(a.get().code, 'https://site.example/'), me: 'Ravi' })).toEqual({ ok: true });
  const settle = async () => { for (let i = 0; i < 3; i++) for (const phone of [a, b]) await phone.sync(); };
  return { world, a, b, settle, find: title => Object.entries(a.get().plan.items).find(([, fields]) => fields.title?.[0] === title)[0] };
}

describe('a plan shared by two phones', () => {
  let f;
  beforeEach(async () => {
    f = await family();
    f.a.add({ title: 'Dentist', date: DAY }); f.b.add({ title: 'Groceries', date: DAY });
    await f.settle();
  });
  it('shows what each person adds, and who added it', () => {
    for (const phone of [f.a, f.b]) expect(list(phone)).toEqual(['28 Dentist', '28 Groceries']);
    expect(sharedPlanGroups(f.a.get().plan)[0].items.map(item => item.by)).toEqual(['Amma', 'Ravi']);
  });
  it('keeps both changes when two people change the same item at once', async () => {
    const id = f.find('Groceries');
    f.world.online = false;
    f.a.change(id, { note: 'milk' }); f.b.change(id, { time: '18:00' });
    await f.settle();
    expect(f.a.get()).toMatchObject({ pending: true, problem: 'offline' });
    f.world.online = true;
    await f.settle();
    for (const phone of [f.a, f.b]) { expect(list(phone)).toEqual(['28 Groceries 18:00 milk', '28 Dentist']); expect(phone.get()).toMatchObject({ pending: false, problem: '' }); }
  });
  it('moves an item without leaving a copy on the old day', async () => {
    f.a.change(f.find('Dentist'), { date: '2026-12-29' });
    await f.settle();
    for (const phone of [f.a, f.b]) expect(list(phone)).toEqual(['28 Groceries', '29 Dentist']);
  });
  it('removes an item for everyone, also when another person changes it meanwhile, and can put it back', async () => {
    const id = f.find('Groceries');
    f.a.change(id, { removed: true }); f.b.change(id, { note: 'eggs' });
    await f.settle();
    for (const phone of [f.a, f.b]) expect(list(phone)).toEqual(['28 Dentist']);
    expect(removedSharedItems(f.b.get().plan, f.world.now).map(item => item.title)).toEqual(['Groceries']);
    f.b.change(id, { removed: false });
    await f.settle();
    for (const phone of [f.a, f.b]) expect(list(phone)).toEqual(['28 Dentist', '28 Groceries eggs']);
  });
  it('merges instead of overwriting when someone else saves first', async () => {
    let once = true;
    f.world.hook = async body => { if (body.action === 'write' && once) { once = false; f.b.add({ title: 'From B', date: DAY }); await f.b.sync(); } };
    f.a.add({ title: 'From A', date: DAY });
    await f.a.sync();
    expect(f.a.get()).toMatchObject({ pending: false, problem: '' });
    expect(list(f.a)).toContain('28 From B');
    f.world.hook = null;
    await f.settle();
    for (const phone of [f.a, f.b]) expect(list(phone)).toEqual(['28 Dentist', '28 From A', '28 From B', '28 Groceries']);
  });
  it('puts a change back if the storage ever loses it', async () => {
    const before = new Map(f.world.store.kept);
    f.a.add({ title: 'From A', date: DAY });
    await f.a.sync();
    expect(f.a.get().pending).toBe(false);
    // As if two saves had both been accepted and the older copy won.
    for (const [key, value] of before) f.world.store.kept.set(key, value);
    await f.settle();
    for (const phone of [f.a, f.b]) expect(list(phone)).toEqual(['28 Dentist', '28 From A', '28 Groceries']);
  });
  it('sends a change made while an earlier one is on its way', async () => {
    let once = true;
    f.world.hook = async body => { if (body.action === 'write' && once) { once = false; f.a.add({ title: 'Second', date: DAY }); } };
    f.a.add({ title: 'First', date: DAY });
    await f.a.sync();
    expect(f.a.get().pending).toBe(false);
    await f.b.sync();
    expect(list(f.b)).toEqual(['28 Dentist', '28 First', '28 Groceries', '28 Second']);
  });
  it('asks for nothing it already has', async () => {
    f.world.bodies.length = 0;
    const answers = [];
    const store = f.world.store.getWithMetadata;
    f.world.store.getWithMetadata = async (...args) => { const found = await store(...args); answers.push(found.etag); return found; };
    await f.a.sync();
    expect(f.world.bodies.map(body => JSON.parse(body))).toEqual([{ action: 'read', address: expect.any(String), version: answers[0] }]);
  });
  it('changes the link: the old one stops, the new one opens the same plan', async () => {
    const old = f.a.get().code;
    f.b.change(f.find('Dentist'), { note: 'x-ray' });
    expect(await f.a.changeLink()).toEqual({ ok: true });
    expect(f.a.get().code).not.toBe(old);
    expect(f.a.get().nextCode).toBeUndefined();
    await f.b.sync();
    expect(f.b.get().ended).toBe('closed');
    expect(f.b.add({ title: 'Too late' }).ok).toBe(false);
    expect((await f.world.phone().join({ code: old })).reason).toBe('closed');
    expect(await f.b.join({ code: f.a.get().code, me: 'Ravi' })).toEqual({ ok: true });
    await f.settle();
    for (const phone of [f.a, f.b]) expect(list(phone)).toEqual(['28 Dentist x-ray', '28 Groceries']);
  });
  it('finishes a link change whose answer was lost', async () => {
    f.world.after = async body => { if (body.action === 'close') throw new TypeError('Failed to fetch'); };
    expect(await f.a.changeLink()).toMatchObject({ ok: false, reason: 'offline' });
    f.world.after = null;
    const { nextCode } = f.a.get();
    await f.a.sync();
    expect(f.a.get()).toMatchObject({ code: nextCode, pending: false });
    expect(f.a.get().ended).toBeUndefined();
    expect(list(f.a)).toEqual(['28 Dentist', '28 Groceries']);
  });
  it('finishes it too when the button is pressed again', async () => {
    f.world.after = async body => { if (body.action === 'close') throw new TypeError('Failed to fetch'); };
    await f.a.changeLink();
    f.world.after = null;
    const { nextCode } = f.a.get();
    expect(await f.a.changeLink()).toEqual({ ok: true });
    expect(f.a.get().code).toBe(nextCode);
  });
  it('follows the other person when they changed the link first', async () => {
    f.world.hook = async body => { if (body.action === 'close') throw new TypeError('Failed to fetch'); };
    await f.a.changeLink();
    f.world.hook = null;
    await f.a.sync();
    expect(f.a.get().ended).toBeUndefined(); // the old link still works
    expect(await f.b.changeLink()).toEqual({ ok: true });
    await f.a.sync();
    expect(f.a.get().ended).toBe('closed');
  });
  it('does not split the plan when two people change the link at once', async () => {
    let once = true;
    f.world.hook = async body => { if (body.action === 'close' && once) { once = false; expect((await f.b.changeLink()).ok).toBe(true); } };
    expect(await f.a.changeLink()).toMatchObject({ ok: false, reason: 'closed' });
    expect(f.a.get()).toMatchObject({ ended: 'closed' });
    expect(f.b.get().ended).toBeUndefined();
  });
  it('closes for everyone, and can start again from a copy', async () => {
    const { code } = f.a.get();
    expect(await f.a.closeForAll()).toEqual({ ok: true });
    expect(f.a.get()).toBeNull();
    expect([...f.world.store.kept.values()].map(({ text }) => Object.keys(JSON.parse(text)))).toEqual([['closed']]);
    await f.b.sync();
    expect(f.b.get().ended).toBe('closed');
    expect(await f.b.start({ me: 'Ravi', plan: f.b.get().plan })).toEqual({ ok: true });
    expect(f.b.get().code).not.toBe(code);
    expect(list(f.b)).toEqual(['28 Dentist', '28 Groceries']);
  });
  it('leaves on one device only', async () => {
    expect(f.b.leave()).toEqual({ ok: true });
    expect(f.b.storage.map.size).toBe(0);
    await f.a.sync();
    expect(list(f.a)).toHaveLength(2);
  });
  it('reads the saved copy after a restart, and says when the phone cannot save', async () => {
    const again = f.world.phone(f.a.storage);
    expect(list(again)).toEqual(['28 Dentist', '28 Groceries']);
    f.a.storage.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    expect(again.add({ title: 'Lost?', date: DAY })).toMatchObject({ ok: false, error: expect.stringMatching(/could not save/) });
    expect(list(again)).toHaveLength(2);
    await expect(again.sync()).resolves.toBeUndefined();
  });
  it('never sends the code, a name or an item in readable form', () => {
    const { code } = f.a.get();
    expect(f.world.bodies.length).toBeGreaterThan(4);
    for (const body of f.world.bodies) expect(body).not.toMatch(new RegExp(`${code}|Dentist|Groceries|Amma|Family`));
    for (const { text } of f.world.store.kept.values()) expect(text).toMatch(/^\{"data":"[\w-]+"\}$/);
  });
  it('does not mistake a paused site for a missing plan', async () => {
    const paused = createSharedPlanStore({ url: 'https://plan.example/x', storage: f.a.storage, now: () => ++f.world.now, fetcher: async () => new Response('<h1>Site not available</h1>', { status: 404 }) });
    await paused.sync();
    expect(paused.get()).toMatchObject({ problem: 'busy' });
    expect(paused.get().ended).toBeUndefined();
    expect(list(paused)).toHaveLength(2);
  });
  it('reports a plan that has gone, and keeps the copy', async () => {
    f.world.store.kept.clear();
    await f.a.sync();
    expect(f.a.get().ended).toBe('missing');
    expect(list(f.a)).toHaveLength(2);
    expect(f.world.store.kept.size).toBe(0);
  });
});

it('reaches the same plan on five phones after random changes in random order', async () => {
  const { world, a, b } = await family();
  const phones = [a, b, world.phone(), world.phone(), world.phone()];
  for (const phone of phones.slice(2)) await phone.join({ code: a.get().code });
  let seed = 7;
  const pick = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  let added = 0;
  for (let step = 0; step < 400; step++) {
    const phone = phones[pick(5)];
    const ids = Object.keys(phone.get().plan.items);
    const id = ids[pick(ids.length || 1)];
    world.online = pick(4) > 0;
    const action = pick(6);
    if (action === 0 || !id) { if (phone.add({ title: `Item ${++added}`, date: DAY }).ok === false) throw new Error('add'); }
    else if (action === 1) phone.change(id, { removed: pick(3) > 0 });
    else if (action === 2) phone.change(id, { date: `2026-12-${20 + pick(10)}` });
    else if (action === 3) phone.change(id, { note: `note ${step}` });
    else await phone.sync();
  }
  world.online = true;
  for (let round = 0; round < 3; round++) for (const phone of phones) await phone.sync();
  const views = phones.map(phone => JSON.stringify(mergeSharedPlans(phone.get().plan, phone.get().plan)));
  expect(new Set(views).size).toBe(1);
  expect(Object.keys(a.get().plan.items)).toHaveLength(added);
  expect(added).toBeGreaterThan(40);
});

describe('the plan itself', () => {
  it('lets a correction win after a phone with a wrong clock', () => {
    const { id, plan } = addSharedItem(newSharedPlan('Family', NOW), { title: 'Trip', date: DAY }, NOW + 400 * 86_400_000);
    expect(sharedPlanGroups(changeSharedItem(plan, id, { title: 'Beach trip' }, NOW))[0].items[0].title).toBe('Beach trip');
  });
  it('forgets the details of old removals but not the removal itself', () => {
    const first = addSharedItem(newSharedPlan('Family', NOW), { title: 'Old', date: DAY, note: 'private' }, NOW);
    const removed = changeSharedItem(first.plan, first.id, { removed: true }, NOW);
    expect(removedSharedItems(removed, NOW + 1)).toHaveLength(1);
    const later = tidySharedPlan(removed, NOW + KEEP_REMOVED + 2);
    expect(later.items[first.id]).toEqual({ removed: [true, NOW + 1] });
    // A phone that still has the item cannot bring it back.
    expect(countSharedItems(mergeSharedPlans(later, first.plan))).toBe(0);
    expect(tidySharedPlan(removed, NOW + FORGET_REMOVED + 2).items).toEqual({});
  });
  it('drops anything it does not know or that is unsafe', () => {
    const good = '0123456789abcdef';
    const raw = JSON.parse(`{"format":"newsnweather-shared-plan","version":1,"id":"${good}","name":["Family",1],"items":{
      "${good}":{"title":["Trip",1],"link":["javascript:alert(1)",1],"date":["2026-02-30",1],"time":["9pm",1],"done":["yes",1],"extra":["x",1],"note":["ok","1"]},
      "__proto__":{"title":["Bad",1]},"short":{"title":["Bad",1]},"fedcba9876543210":{"title":["   ",1]}}}`);
    expect(readSharedPlan(raw).plan.items).toEqual({ [good]: { title: ['Trip', 1] } });
    expect(readSharedPlan({ ...raw, version: 2 })).toEqual({ error: 'newer' });
    for (const bad of [null, [], {}, { ...raw, id: 'x' }, { ...raw, items: null }, { ...raw, name: 'x' }]) expect(readSharedPlan(bad).error).toBe('damaged');
  });
  it('refuses unusable details and more than it can hold', async () => {
    const { a } = await family();
    for (const values of [{ title: '' }, { title: 'x'.repeat(201) }, { title: 'x', link: 'javascript:1' }, { title: 'x', unknown: 1 }]) expect(a.add(values).ok).toBe(false);
    const state = a.get();
    for (let i = countSharedItems(state.plan); i < MAX_SHARED_ITEMS; i++) state.plan = addSharedItem(state.plan, { title: `Item ${i}` }, NOW).plan;
    expect(a.add({ title: 'One more' })).toMatchObject({ ok: false, error: expect.stringMatching(/up to 500/) });
  });
});

describe('the code', () => {
  it('is long, easy to read out and accepted as typed, or as a link', () => {
    const codes = new Set(Array.from({ length: 200 }, newPlanCode));
    expect(codes.size).toBe(200);
    const [code] = codes;
    expect(showPlanCode(code)).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/);
    for (const typed of [code, showPlanCode(code).toLowerCase(), ` ${code.replace(/0/g, 'O').replace(/1/g, 'l')} `, planLink(code, 'https://site.example/app/'), `Join us: ${planLink(code, 'https://site.example/')}`]) expect(readPlanCode(typed)).toBe(code);
    for (const typed of ['', null, code.slice(1), `${code}A`, `${code.slice(1)}U`, 'https://site.example/#/my-planner']) expect(readPlanCode(typed)).toBe('');
    expect(planLinkInAddress(new URL(planLink(code, 'https://site.example/')).hash)).toBe(code);
    expect(planLinkInAddress('#/my-planner?import=z1')).toBeNull();
  });
  it('opens only its own plan', async () => {
    const [one, two] = await Promise.all([openPlanCode(newPlanCode()), openPlanCode(newPlanCode())]);
    const data = await lockPlan(one, { secret: 'தமிழ்' });
    expect(await unlockPlan(one, data)).toEqual({ secret: 'தமிழ்' });
    await expect(unlockPlan(two, data)).rejects.toThrow();
    await expect(unlockPlan(one, `${data[0] === 'A' ? 'B' : 'A'}${data.slice(1)}`)).rejects.toThrow();
    expect(one.address).toMatch(/^[0-9a-f]{32}$/);
    expect(one.address).not.toBe(two.address);
  });
});

describe('the storage service', () => {
  const address = 'a'.repeat(32), mark = 'b'.repeat(32);
  const ask = async (body, { store = memoryStore(), headers = {}, method = 'POST', maxPlans } = {}) => {
    const response = await serveSharedPlan(new Request('https://plan.example/api/shared-plan', { method, headers: { 'content-type': 'application/json', origin: SITE, ...headers }, ...(method === 'POST' && { body: typeof body === 'string' ? body : JSON.stringify(body) }) }), { store, maxPlans });
    return { status: response.status, body: await response.json().catch(() => null), allowed: response.headers.get('access-control-allow-origin'), cache: response.headers.get('cache-control') };
  };
  it('answers only the pages of the site it serves', async () => {
    const store = memoryStore();
    expect(await ask(null, { method: 'OPTIONS' })).toMatchObject({ status: 204, allowed: SITE });
    for (const origin of ['null', 'https://other.example', `${SITE}.evil.example`, SITE.replace('https', 'http')]) {
      expect(await ask({ action: 'write', address, data: 'x' }, { store, headers: { origin } })).toMatchObject({ status: 403, allowed: null });
    }
    expect(store.kept.size).toBe(0);
    expect(readSites(' https://a.example/, https://b.example ')).toEqual(['https://a.example', 'https://b.example']);
  });
  it('refuses malformed, oversized and unversioned requests', async () => {
    const status = async (body, options) => (await ask(body, options)).status;
    for (const body of ['{', 'null', {}, { action: 'read' }, { action: 'read', address: '../x' }, { action: 'read', address, version: 5 }, { action: 'other', address }, { action: 'write', address }, { action: 'write', address, data: '{"a":1}' }, { action: 'close', address }, { action: 'close', address, version: '"v1"' }]) expect(await status(body)).toBe(400);
    expect(await status(null, { method: 'GET' })).toBe(405);
    expect(await status({ action: 'read', address }, { headers: { 'content-type': 'text/plain' } })).toBe(415);
    expect(await status({ action: 'write', address, data: 'x'.repeat(500_001) })).toBe(413);
  });
  it('writes only on top of the named version and keeps a closed plan closed', async () => {
    const store = memoryStore();
    const send = body => ask({ address, ...body }, { store });
    const { body: first } = await send({ action: 'write', data: 'one' });
    expect((await send({ action: 'write', data: 'two' })).body).toEqual({ code: 'conflict' });
    expect((await send({ action: 'write', data: 'two', version: '"old"' })).status).toBe(409);
    expect(await send({ action: 'read' })).toMatchObject({ status: 200, cache: 'no-store', body: { version: first.version, data: 'one' } });
    expect((await send({ action: 'read', version: first.version })).body).toEqual({ version: first.version });
    expect((await send({ action: 'close', version: first.version, mark })).status).toBe(200);
    expect(await send({ action: 'read' })).toMatchObject({ status: 410, body: { code: 'closed', mark } });
    expect((await send({ action: 'write', data: 'again' })).status).toBe(409);
    expect((await send({ action: 'write', data: 'again', version: first.version })).status).toBe(409);
  });
  it('limits how many plans it keeps, and reports a storage fault', async () => {
    const store = memoryStore();
    for (const start of ['1', '2']) expect((await ask({ action: 'write', address: start.repeat(32), data: 'x' }, { store, maxPlans: 2 })).status).toBe(200);
    expect(await ask({ action: 'write', address, data: 'x' }, { store, maxPlans: 2 })).toMatchObject({ status: 507, body: { code: 'full' } });
    expect((await ask({ action: 'read', address }, { store: { getWithMetadata: async () => { throw new Error('down'); } } })).body).toEqual({ code: 'busy' });
  });
});

it('is off unless a plain https address is given, and checks less often when unused or failing', () => {
  expect(sharedPlanUrl()).toBe('');
  expect(sharedPlanUrl('https://plan.example/api/shared-plan')).toBe('https://plan.example/api/shared-plan');
  for (const url of ['', null, 'http://plan.example/x', 'plan.example', 'https://plan.example/x?key=1']) expect(sharedPlanUrl(url)).toBe('');
  expect(nextCheck()).toBe(CHECK_EVERY);
  expect(nextCheck({ unused: LEFT_ALONE + 1 })).toBe(CHECK_RARELY);
  expect([1, 2, 9].map(failures => nextCheck({ failures }))).toEqual([60_000, 120_000, CHECK_RARELY]);
  expect(SHARED_PLAN_KEY).toBe('newsapp.planner.shared.v1');
});
