// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askIdentity, readSites, servePlannerAccount } from '../../../netlify/planner-accounts/service.mjs';
import { createStep, readStep, start } from '../../../netlify/planner-accounts/public/account.js';
import plannerStorage from '../../utils/plannerStorage.js';
import { parsePlannerTransfer } from '../plannerTransfer.js';
import { createAccountAuth, failure } from './accountAuth.js';
import { ACCOUNT_KEY, accountsUrl } from './accountOption.js';
import { accountDocument, accountPart, mergeAccountPlans, sameAccountPlan, withAccountPart } from './accountPlan.js';
import { createAccountStore } from './accountStore.js';

const SITE = readSites()[0];
const URL_ = 'https://accounts.example';
const AMMA = { id: '0a000000-0000-4000-8000-00000000000a', email: 'amma@example.com', confirmed_at: '2027-01-01T00:00:00Z' };
const RAVI = { id: '0b000000-0000-4000-8000-00000000000b', email: 'ravi@example.com', confirmed_at: '2027-01-01T00:00:00Z' };
let clock = Date.parse('2027-01-02T06:00:00Z');
const stamp = () => new Date(clock += 1000).toISOString();
const item = (title, more = {}) => ({ id: `id-${title}`, savedPlanId: `id-${title}`, title, planUpdatedAt: stamp(), ...more });

// The storage as Netlify describes it: a write succeeds only on the version it names.
function memoryStore() {
  const kept = new Map();
  let edition = 0;
  return {
    kept,
    async getWithMetadata(key) { const found = kept.get(key); return found ? { etag: found.etag, data: JSON.parse(found.text), metadata: {} } : null; },
    async setJSON(key, value, { onlyIfMatch, onlyIfNew }) {
      if (onlyIfNew ? kept.has(key) : kept.get(key)?.etag !== onlyIfMatch) return { modified: false };
      const etag = `"v${++edition}"`;
      kept.set(key, { etag, text: JSON.stringify(value) });
      return { modified: true, etag };
    },
    async delete(key) { kept.delete(key); },
    async list({ prefix }) { return { blobs: [...kept.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }; },
  };
}
const memory = () => { const map = new Map(); return { map, getItem: key => map.get(key) ?? null, setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); } }; };

function world() {
  const w = { store: memoryStore(), people: [AMMA, RAVI], passes: new Map(), online: true, before: null, calls: [], maxAccounts: 150 };
  w.serve = request => servePlannerAccount(request, {
    store: w.store, maxAccounts: w.maxAccounts,
    whoIs: async pass => w.people.find(person => person === w.passes.get(pass)) || null,
    removeUser: async id => { w.people = w.people.filter(person => person.id !== id); },
  });
  w.ask = (pass, body, { origin = SITE, method = 'POST', type = 'application/json' } = {}) => w.serve(new Request(`${URL_}/api/planner-account`, {
    method, headers: { origin, ...(type && { 'content-type': type }), ...(pass && { authorization: `Bearer ${pass}` }) }, ...(method === 'POST' && { body: JSON.stringify(body) }) }));
  w.device = (plan, { storage = memory(), dismissed = [] } = {}) => {
    const kept = { value: plan ? { plan, dismissed } : null, full: false };
    const planner = {
      readStored: () => ({ ...structuredClone(kept.value || { plan: {}, dismissed: [] }), present: kept.value !== null }),
      replaceStored: next => { if (kept.full) return { ok: false }; kept.value = structuredClone(next); return { ok: true }; },
    };
    let session = null;
    const auth = {
      signIn: async email => { const person = w.people.find(p => p.email === email); if (!person) throw failure('password'); session = `pass-${w.passes.size}`; w.passes.set(session, person); return { id: person.id, email }; },
      pass: async renew => { if (!session || (renew && !w.passes.has(`${session}-renewed`))) throw failure('signin'); if (renew) session = `${session}-renewed`; return session; },
      signOut: () => { session = null; },
      canSignUp: async () => false,
    };
    const fetcher = async (url, options) => {
      if (!w.online) throw new TypeError('Failed to fetch');
      const body = JSON.parse(options.body);
      w.calls.push(body.action);
      await w.before?.(body);
      return w.serve(new Request(url, { method: 'POST', headers: { ...options.headers, origin: SITE }, body: options.body }));
    };
    const account = createAccountStore({ url: URL_, auth, planner, storage, fetcher, now: () => ++clock, pause: async () => {} });
    return Object.assign(account, {
      kept, storage, auth, expire: ({ renewable = false } = {}) => { if (renewable) w.passes.set(`${session}-renewed`, w.passes.get(session)); w.passes.delete(session); },
      change(edit) { const next = structuredClone(kept.value || { plan: {}, dismissed: [] }); edit(next.plan, next); kept.value = next; },
      titles: () => Object.entries(kept.value?.plan || {}).flatMap(([date, rows]) => rows.map(row => `${date.slice(5)} ${row.title}${row.note ? ` (${row.note})` : ''}`)).sort(),
    });
  };
  w.stored = person => { const found = w.store.kept.get(`plan/${person.id}`); return found ? Object.entries(JSON.parse(found.text).plan).flatMap(([date, rows]) => rows.map(row => `${date.slice(5)} ${row.title}`)).sort() : null; };
  return w;
}
const DAY = '2027-01-05', LATER = '2027-01-09';
const plan = (...titles) => ({ [DAY]: titles.map(title => item(title)) });

describe('the account service', () => {
  let w, a, b;
  const doc = (...titles) => accountDocument({ plan: plan(...titles), dismissed: [] }, clock);
  beforeEach(() => { w = world(); w.passes.set('pass-a', AMMA); w.passes.set('pass-b', RAVI); a = body => w.ask('pass-a', body); b = body => w.ask('pass-b', body); });

  it('never lets one account read, change or delete the plan of another', async () => {
    const mine = await (await b({ action: 'write', data: doc('Ravi only') })).json();
    const claims = { id: RAVI.id, user: RAVI.id, account: RAVI.id, email: RAVI.email, key: `plan/${RAVI.id}`, address: RAVI.id, sub: RAVI.id };
    const read = await a({ action: 'read', ...claims });
    expect([read.status, await read.json()]).toEqual([404, { code: 'missing' }]);
    // Not even with the version of the other plan, and with every name a request could carry.
    expect((await a({ action: 'write', version: mine.version, data: doc('Changed by Amma'), ...claims })).status).toBe(409);
    expect((await a({ action: 'write', data: doc('Amma only'), ...claims })).status).toBe(200);
    expect(w.stored(RAVI)).toEqual(['01-05 Ravi only']);
    expect((await a({ action: 'delete', ...claims })).status).toBe(200);
    expect(w.stored(RAVI)).toEqual(['01-05 Ravi only']);
    expect(w.people).toEqual([RAVI]);
    expect((await (await b({ action: 'read' })).json()).data.plan[DAY][0].title).toBe('Ravi only');
  });
  it('refuses a missing, expired, unconfirmed or deleted person before it touches the storage', async () => {
    const touched = vi.spyOn(w.store, 'getWithMetadata');
    w.passes.set('new', { ...RAVI, confirmed_at: null });
    w.passes.set('odd', { ...RAVI, id: '../plan/other' });
    for (const pass of [null, 'expired', 'new', 'odd']) {
      const response = await w.ask(pass, { action: 'read' });
      expect([pass, response.status, await response.json()]).toEqual([pass, 401, { code: 'signin' }]);
    }
    await a({ action: 'delete' });
    expect((await a({ action: 'write', data: doc('Back again') })).status).toBe(401);
    expect(touched).not.toHaveBeenCalled();
    expect(w.store.kept.size).toBe(0);
  });
  it('asks the sign-in service itself, and takes no answer for a refusal', async () => {
    const seen = [];
    const ask = status => askIdentity('https://x.example/.netlify/identity', async (url, options) => { seen.push([url, options.headers.Authorization]); return new Response(JSON.stringify(AMMA), { status }); })('abc');
    expect(await ask(200)).toEqual(AMMA);
    expect(seen[0]).toEqual(['https://x.example/.netlify/identity/user', 'Bearer abc']);
    for (const status of [400, 401, 404]) expect(await ask(status)).toBeNull();
    for (const status of [429, 500, 503]) await expect(ask(status)).rejects.toThrow();
    await expect(askIdentity(undefined)('abc')).rejects.toThrow();
  });
  it('answers only known sites, and only whole plans of a limited size and number', async () => {
    expect((await w.ask('pass-a', { action: 'read' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect(readSites('https://news.example/, ')).toEqual([...readSites(), 'https://news.example']);
    const preflight = await w.ask('', null, { method: 'OPTIONS' });
    expect([preflight.status, preflight.headers.get('access-control-allow-origin'), preflight.headers.get('access-control-allow-headers')]).toEqual([204, SITE, 'Authorization, Content-Type']);
    expect((await w.ask('pass-a', null, { method: 'OPTIONS', origin: 'https://evil.example' })).headers.get('access-control-allow-origin')).toBeNull();
    for (const data of [null, [], { plan: {} }, { ...doc('x'), plan: { [DAY]: 'x' } }, { ...doc('x'), dismissed: 'x' }]) expect((await a({ action: 'write', data })).status).toBe(400);
    expect((await a({ action: 'write', data: { ...doc('x'), extra: 'x'.repeat(1_001_000) } })).status).toBe(413);
    expect((await a({ action: 'list' })).status).toBe(400);
    w.maxAccounts = 1;
    const { version } = await (await a({ action: 'write', data: doc('One') })).json();
    expect((await b({ action: 'write', data: doc('Two') })).status).toBe(507);
    expect((await a({ action: 'write', version, data: doc('Still mine') })).status).toBe(200);
  });
  it('never overwrites a newer copy unseen', async () => {
    const { version } = await (await a({ action: 'write', data: doc('One') })).json();
    expect((await a({ action: 'write', data: doc('New') })).status).toBe(409);
    expect((await a({ action: 'write', version, data: doc('Two') })).status).toBe(200);
    expect((await a({ action: 'write', version, data: doc('Three') })).status).toBe(409);
    expect(w.stored(AMMA)).toEqual(['01-05 Two']);
  });
});

describe('a plan on several devices', () => {
  let w, phone, laptop;
  const settle = async () => { for (let i = 0; i < 3; i++) { await phone.sync(); await laptop.sync(); } };
  beforeEach(async () => {
    w = world();
    phone = w.device(plan('Dentist', 'Groceries'));
    laptop = w.device(null);
    expect((await phone.signIn(AMMA.email, 'x')).ok).toBe(true);
    expect((await phone.choose({ add: true })).ok).toBe(true);
    expect((await laptop.signIn(AMMA.email, 'x')).ok).toBe(true);
  });
  const row = (device, title) => Object.values(device.kept.value.plan).flat().find(entry => entry.title === title);

  it('opens the same plan on the second device', () => {
    expect(laptop.titles()).toEqual(['01-05 Dentist', '01-05 Groceries']);
    expect(laptop.isSaved()).toBe(true);
  });
  it('keeps changes made on both while neither had a connection', async () => {
    w.online = false;
    phone.change(p => { Object.assign(p[DAY][0], { note: 'Bring card', planUpdatedAt: stamp() }); p[DAY].push(item('Call Mum')); });
    laptop.change(p => { const [moved] = p[DAY].splice(0, 1); p[LATER] = [{ ...moved, planDate: LATER, plannerDayChosen: true, planUpdatedAt: stamp() }]; });
    await settle();
    expect([phone.get().problem, phone.isSaved()]).toEqual(['offline', false]);
    w.online = true;
    await settle();
    for (const device of [phone, laptop]) expect(device.titles()).toEqual(['01-05 Call Mum', '01-05 Groceries', '01-09 Dentist (Bring card)']);
    expect(phone.get().problem).toBe('');
  });
  it('takes the later edit of the same detail', async () => {
    laptop.change(p => { Object.assign(p[DAY][0], { note: 'later', planUpdatedAt: new Date(clock + 9_000_000).toISOString() }); });
    phone.change(p => { Object.assign(p[DAY][0], { note: 'earlier', planUpdatedAt: stamp() }); });
    await settle();
    expect([row(phone, 'Dentist').note, row(laptop, 'Dentist').note]).toEqual(['later', 'later']);
  });
  it('carries a removal over, unless the item was changed elsewhere since', async () => {
    phone.change(p => { p[DAY] = []; });
    laptop.change(p => { Object.assign(p[DAY][1], { note: 'Milk', planUpdatedAt: stamp() }); });
    await settle();
    for (const device of [phone, laptop]) expect(device.titles()).toEqual(['01-05 Groceries (Milk)']);
  });
  it('shares dismissed ideas and brings back one that was restored', async () => {
    phone.change((p, all) => { all.dismissed = ['idea-1', 'idea-2']; });
    await settle();
    laptop.change((p, all) => { all.dismissed = ['idea-2']; });
    await settle();
    expect(phone.kept.value.dismissed).toEqual(['idea-2']);
  });
  it('loses nothing that is changed while a save is on its way', async () => {
    w.before = body => { if (body.action !== 'write') return; w.before = null; phone.change(p => { p[DAY].push(item('Typed meanwhile')); }); };
    phone.change(p => { p[DAY].push(item('First')); });
    await phone.sync();
    expect(w.stored(AMMA)).toEqual(['01-05 Dentist', '01-05 First', '01-05 Groceries', '01-05 Typed meanwhile']);
  });
  it('merges when another device was faster', async () => {
    w.before = async body => { if (body.action !== 'write') return; w.before = null; laptop.change(p => { p[DAY].push(item('Faster')); }); await laptop.sync(); };
    phone.change(p => { p[DAY].push(item('Slower')); });
    await phone.sync();
    expect(w.stored(AMMA)).toEqual(['01-05 Dentist', '01-05 Faster', '01-05 Groceries', '01-05 Slower']);
  });
  it('does not read a lost copy as a removal, on either side', async () => {
    phone.kept.value = null;
    await phone.sync();
    expect(phone.titles()).toEqual(['01-05 Dentist', '01-05 Groceries']);
    w.store.kept.clear();
    await laptop.sync();
    expect(w.stored(AMMA)).toEqual(['01-05 Dentist', '01-05 Groceries']);
  });
  it('asks for nothing and writes nothing when nothing changed', async () => {
    w.calls.length = 0;
    await phone.sync();
    expect(w.calls).toEqual(['read']);
  });
  it('keeps the plan usable after the sign-in ended, and sends the changes after signing in again', async () => {
    phone.expire();
    phone.change(p => { p[DAY].push(item('Meanwhile')); });
    await phone.sync();
    expect([phone.get().problem, phone.titles().length]).toEqual(['signin', 3]);
    expect(w.stored(AMMA)).toHaveLength(2);
    expect((await phone.signIn(AMMA.email, 'x')).ok).toBe(true);
    expect(w.stored(AMMA)).toHaveLength(3);
  });
  it('renews a pass that only looks valid because the clock of the device is slow', async () => {
    phone.expire({ renewable: true });
    phone.change(p => { p[DAY].push(item('Meanwhile')); });
    await phone.sync();
    expect([phone.get().problem, w.stored(AMMA).length]).toEqual(['', 3]);
  });
  it('does not mix in another person who signs in on the same device', async () => {
    const result = await phone.signIn(RAVI.email, 'x');
    expect([result.ok, result.reason]).toEqual([false, 'other']);
    await phone.sync();
    expect(w.stored(RAVI)).toBeNull();
  });
  it('leaves the account alone when the device cannot store its answer', async () => {
    laptop.change(p => { p[DAY].push(item('New')); });
    await laptop.sync();
    phone.kept.full = true;
    await phone.sync();
    expect([phone.get().problem, phone.titles()]).toEqual(['storage', ['01-05 Dentist', '01-05 Groceries']]);
    phone.kept.full = false;
    await settle();
    expect([phone.titles().length, w.stored(AMMA).length]).toEqual([3, 3]);
  });
});

describe('a plan that was on the device before', () => {
  it('is not sent or changed until the person chooses, and cancelling leaves everything as it was', async () => {
    const w = world(), phone = w.device(plan('Mine'));
    const before = structuredClone(phone.kept.value);
    expect((await phone.signIn(AMMA.email, 'x')).ok).toBe(true);
    expect(phone.get()).toMatchObject({ link: null, choice: { here: 1, there: 0 } });
    expect([w.stored(AMMA), phone.kept.value]).toEqual([null, before]);
    phone.cancelChoice();
    await phone.sync();
    expect([phone.get().link, phone.kept.value, phone.storage.getItem(ACCOUNT_KEY), w.stored(AMMA)]).toEqual([null, before, null, null]);
  });
  async function apart() {
    const w = world(), laptop = w.device(null), tablet = w.device(plan('Family dinner'), { dismissed: ['idea'] });
    await laptop.signIn(AMMA.email, 'x');
    laptop.change(p => { p[DAY] = [item('Private')]; });
    await laptop.sync();
    await tablet.signIn(AMMA.email, 'x');
    return { w, laptop, tablet };
  }
  it('can be kept apart, and comes back when signing out', async () => {
    const { w, tablet } = await apart();
    expect(tablet.get().choice).toMatchObject({ here: 1, there: 1 });
    await tablet.choose({ add: false });
    expect([tablet.titles(), w.stored(AMMA)]).toEqual([['01-05 Private'], ['01-05 Private']]);
    expect((await tablet.signOut({ remove: true })).ok).toBe(true);
    expect([tablet.titles(), tablet.kept.value.dismissed, w.stored(AMMA)]).toEqual([['01-05 Family dinner'], ['idea'], ['01-05 Private']]);
  });
  it('can join what the account already holds', async () => {
    const { w, tablet } = await apart();
    await tablet.choose({ add: true });
    expect([tablet.titles(), w.stored(AMMA)]).toEqual([['01-05 Family dinner', '01-05 Private'], ['01-05 Family dinner', '01-05 Private']]);
  });
  it('is set aside only once the account plan has arrived', async () => {
    const { w, tablet } = await apart();
    w.online = false;
    await tablet.choose({ add: false });
    expect([tablet.titles(), tablet.get().problem]).toEqual([['01-05 Family dinner'], 'offline']);
    tablet.change(p => { p[DAY].push(item('Added offline')); });
    w.online = true;
    await tablet.sync();
    expect([tablet.titles(), w.stored(AMMA)]).toEqual([['01-05 Private'], ['01-05 Private']]);
    await tablet.signOut({ remove: true });
    expect(tablet.titles()).toEqual(['01-05 Added offline', '01-05 Family dinner']);
  });
  it('survives a crash in the middle of setting it aside', async () => {
    const { w, tablet } = await apart();
    w.online = false;
    await tablet.choose({ add: false });
    w.online = true;
    // The plan was replaced, but the last note about it was never written.
    const link = JSON.parse(tablet.storage.getItem(ACCOUNT_KEY));
    tablet.storage.setItem(ACCOUNT_KEY, JSON.stringify({ ...link, aside: structuredClone(tablet.kept.value) }));
    tablet.kept.value = { plan: plan('Private'), dismissed: [] };
    await tablet.sync();
    await tablet.signOut({ remove: true });
    expect(tablet.titles()).toEqual(['01-05 Family dinner']);
  });
});

describe('signing out and leaving', () => {
  let w, phone;
  beforeEach(async () => { w = world(); phone = w.device(plan('Dentist')); await phone.signIn(AMMA.email, 'x'); await phone.choose({ add: true }); });
  it('keeps the plan on the device, also without a connection, and sends nothing afterwards', async () => {
    w.online = false;
    expect((await phone.signOut()).ok).toBe(true);
    w.online = true;
    w.calls.length = 0;
    phone.change(p => { p[DAY].push(item('After')); });
    await phone.sync();
    expect([phone.titles(), phone.storage.getItem(ACCOUNT_KEY), w.calls, w.stored(AMMA)]).toEqual([['01-05 After', '01-05 Dentist'], null, [], ['01-05 Dentist']]);
  });
  it('removes the plan from the device only when the account has all of it', async () => {
    w.online = false;
    phone.change(p => { p[DAY].push(item('Unsent')); });
    expect(await phone.signOut({ remove: true })).toMatchObject({ ok: false, reason: 'unsent' });
    expect([phone.titles().length, Boolean(phone.get().link)]).toEqual([2, true]);
    w.online = true;
    expect((await phone.signOut({ remove: true })).ok).toBe(true);
    expect([phone.titles(), w.stored(AMMA)]).toEqual([[], ['01-05 Dentist', '01-05 Unsent']]);
  });
  it('deletes the account and its plan, and keeps the plan on the device', async () => {
    expect((await phone.deleteAccount()).ok).toBe(true);
    expect([w.stored(AMMA), w.people, phone.get().link, phone.titles()]).toEqual([null, [RAVI], null, ['01-05 Dentist']]);
  });
  it('says so and changes nothing when deleting fails', async () => {
    w.online = false;
    expect(await phone.deleteAccount()).toMatchObject({ ok: false, reason: 'offline' });
    expect([Boolean(phone.get().link), w.people.length]).toEqual([true, 2]);
  });
});

describe('the plan as the account holds it', () => {
  it('is an ordinary plan file, which is also the export', () => {
    const part = accountPart({ plan: plan('One'), dismissed: ['x'] });
    const read = parsePlannerTransfer(JSON.stringify(accountDocument(part, clock)));
    expect(read).toMatchObject({ ok: true, rejected: 0, dismissed: ['x'] });
    expect(sameAccountPlan(read, part)).toBe(true);
  });
  it('leaves rows it cannot carry on the device, untouched and in place', () => {
    const odd = { id: 'odd', note: 'no title' }, script = item('Link', { link: 'javascript:alert(1)' });
    const stored = { plan: { someday: [item('Old day')], [DAY]: [odd, script, item('Gone')] }, dismissed: [] };
    const part = accountPart(stored);
    expect([part.left, part.plan[DAY].map(row => row.title)]).toEqual([2, ['Link', 'Gone']]);
    const merged = { plan: { [DAY]: [part.plan[DAY][0]], [LATER]: [item('Added')] }, dismissed: [] };
    const next = withAccountPart(stored, merged).plan;
    expect([next.someday, next[DAY], next[LATER].length]).toEqual([stored.plan.someday, [odd, script], 1]);
  });
  it('counts one item saved on two days as two', () => {
    const twice = { plan: { [DAY]: [item('Show')], [LATER]: [item('Show')] }, dismissed: [] };
    const once = { plan: { [LATER]: twice.plan[LATER] }, dismissed: [] };
    expect(mergeAccountPlans({ base: twice, here: once, there: twice }).plan).toEqual(once.plan);
  });
});

describe('Planner storage', () => {
  beforeEach(() => localStorage.clear());
  it('tells the account about changes, and open pages about a plan that arrived', () => {
    const heard = vi.fn(), page = vi.fn();
    const stop = plannerStorage.onChange(heard);
    window.addEventListener('storage', page);
    expect(plannerStorage.readStored()).toEqual({ plan: {}, dismissed: [], present: false });
    plannerStorage.addItem(DAY, { title: 'Dentist' });
    expect([heard.mock.calls.length > 0, plannerStorage.readStored().present]).toEqual([true, true]);
    heard.mockClear();
    expect(plannerStorage.replaceStored({ plan: plan('Arrived'), dismissed: ['idea'] }).ok).toBe(true);
    expect([plannerStorage.getPlan()[DAY][0].title, [...plannerStorage.getBlacklist()], page.mock.calls[0][0].key, heard.mock.calls.length]).toEqual(['Arrived', ['idea'], 'upAhead_planner', 0]);
    window.removeEventListener('storage', page);
    stop();
  });
  it('is never taken for empty when it cannot be read', () => {
    localStorage.setItem('upAhead_planner', '{broken');
    expect(() => plannerStorage.readStored()).toThrow();
  });
});

describe('signing in with Netlify’s library', () => {
  const pass = (seconds, name = 'x') => `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds, name }))}.s`;
  const answers = { json: (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }) };
  let sent, answer;
  beforeEach(() => {
    localStorage.clear(); sent = [];
    vi.stubGlobal('fetch', async (url, options = {}) => { sent.push({ path: url.slice(`${URL_}/.netlify/identity`.length), headers: options.headers, body: options.body }); return answer(sent.at(-1)); });
  });
  afterEach(() => vi.unstubAllGlobals());
  const session = seconds => request => (request.path === '/token' ? answers.json({ access_token: pass(seconds), refresh_token: 'r1', expires_in: seconds, token_type: 'bearer' }) : answers.json(AMMA));
  const make = () => createAccountAuth({ url: URL_, locks: null });

  it('gives the person from Netlify, and sends only headers that another address may send', async () => {
    answer = session(3600);
    expect(await make().signIn(AMMA.email, 'secret')).toEqual({ id: AMMA.id, email: AMMA.email });
    expect([...new Set(sent.flatMap(request => Object.keys(request.headers)))].sort()).toEqual(['Authorization', 'Content-Type']);
    expect(localStorage.getItem('gotrue.user')).not.toContain('secret');
    make().signOut();
  });
  it('stays signed in when a renewal fails for lack of a connection, and not when it is refused', async () => {
    const auth = make();
    answer = session(10);
    await auth.signIn(AMMA.email, 'x');
    answer = () => { throw new TypeError('Failed to fetch'); };
    await expect(auth.pass()).rejects.toMatchObject({ reason: 'offline' });
    answer = () => answers.json({ msg: 'busy' }, 503);
    await expect(auth.pass()).rejects.toMatchObject({ reason: 'busy' });
    answer = session(3600);
    expect(await auth.pass()).toMatch(/^h\./);
    answer = session(10);
    await auth.signIn(AMMA.email, 'x');
    answer = () => answers.json({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }, 400);
    await expect(auth.pass()).rejects.toMatchObject({ reason: 'signin' });
    await expect(auth.pass()).rejects.toMatchObject({ reason: 'signin' });
  });
  it('signs out on this device only', async () => {
    const auth = make();
    answer = session(3600);
    await auth.signIn(AMMA.email, 'x');
    sent.length = 0;
    auth.signOut();
    expect([sent, localStorage.getItem('gotrue.user')]).toEqual([[], null]);
  });
  it('explains what went wrong', async () => {
    const auth = make();
    for (const [status, body, reason] of [
      [400, { error: 'invalid_grant', error_description: 'No user found with that email, or password invalid.' }, 'password'],
      [400, { error: 'invalid_grant', error_description: 'Email not confirmed' }, 'unconfirmed'],
      [403, { msg: 'Signups not allowed for this instance' }, 'invited'],
      [400, { msg: 'A user with this email address has already been registered' }, 'taken'],
      [429, { msg: 'Rate limit exceeded, try again later' }, 'often'], [500, { msg: 'x' }, 'busy']]) {
      answer = () => answers.json(body, status);
      await expect(auth.signIn('a@b.c', 'x')).rejects.toMatchObject({ reason });
    }
  });
});

describe('the page behind the links in sign-in mails', () => {
  it('knows the links, and uses one only when the person presses the button', async () => {
    expect([readStep('#invite_token=abc').kind, readStep('#/recovery_token=x_-1').token, readStep(''), readStep('#other=1')]).toEqual(['invite_token', 'x_-1', null, null]);
    const done = [];
    const user = { update: async change => { done.push(change); if (done.length < 3) throw new Error('weak'); }, logout: async () => { done.push('out'); } };
    const auth = { recover: async token => { done.push(token); return user; } };
    const run = createStep(readStep('#recovery_token=abc'), auth);
    expect(done).toEqual([]);
    await expect(run('first')).rejects.toThrow();
    await run('second');
    // The link is used once although the first password was refused.
    expect(done).toEqual(['abc', { password: 'first' }, { password: 'second' }, 'out']);
  });
});

describe('the same page in full', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('opens an invited account with the library file that is published beside it', async () => {
    const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
    document.body.innerHTML = /<main>[\s\S]*<\/main>/.exec(read('../../../netlify/planner-accounts/public/index.html'))[0];
    const library = new Function(`${read('../../../node_modules/gotrue-js/browser/gotrue.js')};return GoTrue;`)();
    const sent = [];
    vi.stubGlobal('fetch', async (url, options) => { sent.push([url.split('/identity')[1], options.body && JSON.parse(options.body)]); return url.endsWith('/logout') ? new Response(null, { status: 204 })
      : new Response(JSON.stringify(url.endsWith('/verify') ? { access_token: `h.${btoa('{"exp":9999999999}')}.s`, refresh_token: 'r' } : AMMA), { headers: { 'content-type': 'application/json' } }); });
    const history = { replaceState: vi.fn() };
    start({ document, location: { hash: '#invite_token=abc', origin: 'https://accounts.example', pathname: '/' }, history, GoTrue: library.default || library });
    expect([history.replaceState.mock.calls[0][2], sent, document.getElementById('form').hidden]).toEqual(['/', [], false]);
    const submit = password => { document.getElementById('password').value = password; document.getElementById('form').dispatchEvent(new Event('submit', { cancelable: true })); };
    submit('short');
    expect([sent, document.getElementById('message').textContent]).toEqual([[], 'Use at least 10 characters.']);
    submit('a long password');
    await vi.waitFor(() => expect(document.getElementById('message').textContent).toMatch(/Your account is ready/));
    expect(sent.map(([path]) => path)).toEqual(['/verify', '/user', '/logout']);
    expect(sent[0][1]).toEqual({ token: 'abc', password: 'a long password', type: 'signup' });
  });
});

describe('accounts are optional', () => {
  const option = async address => { vi.resetModules(); vi.stubEnv('VITE_PLANNER_ACCOUNTS_URL', address); return import('./accountOption.js'); };
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllEnvs());
  it('are off without an address', async () => {
    const load = vi.fn();
    localStorage.setItem(ACCOUNT_KEY, '{"id":"x"}');
    const { accountsUrl: url, resumePlannerAccount } = await option('');
    expect([url(), await resumePlannerAccount(load), load.mock.calls.length]).toEqual(['', false, 0]);
    expect([accountsUrl('http://plain.example'), accountsUrl('https://accounts.example/')]).toEqual(['', URL_]);
  });
  it('fetch no sign-in code for someone who never opened the entry', async () => {
    const load = vi.fn(async () => ({ keepPlannerAccount: () => {} }));
    const { resumePlannerAccount } = await option(URL_);
    plannerStorage.addItem(DAY, { title: 'Dentist' });
    expect([await resumePlannerAccount(load), load.mock.calls.length]).toEqual([false, 0]);
    localStorage.setItem(ACCOUNT_KEY, '{"id":"x"}');
    expect([await resumePlannerAccount(load), load.mock.calls.length]).toEqual([true, 1]);
  });
});
