import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const ROOT = 'https://site.example/app/', ENTRY = ROOT + 'assets/index-C4ugd2Ex.js';
const file = (body, type = 'text/javascript; charset=utf-8', status = 200) => () => new Response(body, { status, headers: { 'Content-Type': type } });

/** The real public/sw.js with a small cache store and a network that counts. */
function start({ full = false, stores = new Map() } = {}) {
  const handlers = {}, asked = [], network = {};
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const rows = stores.get(name), key = request => typeof request === 'string' ? new URL(request, ROOT).href : request.url;
    return {
      put: async (request, response) => { if (full) throw new Error('QuotaExceededError'); rows.set(key(request), response); },
      match: async request => rows.get(key(request))?.clone(),
      keys: async () => [...rows.keys()].map(url => ({ url })),
      delete: async request => rows.delete(key(request)),
    };
  };
  const scope = {
    URL, Promise, Response, Math, encodeURIComponent,
    caches: { open, keys: async () => [...stores.keys()], delete: async name => stores.delete(name) },
    fetch: async request => { const url = request.url ?? new URL(request, ROOT).href; asked.push(url); if (!network[url]) throw new TypeError('Failed to fetch'); return network[url](); },
    self: { location: new URL(ROOT), registration: { scope: ROOT }, clients: { claim: async () => {} }, skipWaiting() {}, addEventListener: (type, run) => { handlers[type] = run; } },
  };
  vm.runInNewContext(fs.readFileSync('public/sw.js', 'utf8'), scope);
  const send = async (type, extra) => { const waits = []; let answer; handlers[type]({ waitUntil: job => waits.push(job), respondWith: job => { answer = job; }, ...extra }); const response = await answer; await Promise.all(waits); return response; };
  return { asked, network, stores, get: (url, mode = 'cors') => send('fetch', { request: { url, mode, method: 'GET' } }), activate: () => send('activate') };
}
const programs = stores => [...stores].find(([name]) => name.includes('program'))?.[1] ?? new Map();

describe('service worker', () => {
  it('asks the network for a program file once, then answers from the device', async () => {
    const worker = start(); worker.network[ENTRY] = file('one');
    expect(await (await worker.get(ENTRY)).text()).toBe('one');
    delete worker.network[ENTRY];
    expect(await (await worker.get(ENTRY)).text()).toBe('one');
    expect(await (await worker.get(ENTRY)).text()).toBe('one');
    expect(worker.asked).toEqual([ENTRY]);
  });
  it('still asks the network for the start page every time, so a new release shows at once', async () => {
    const worker = start(); worker.network[ROOT] = file('old', 'text/html');
    await worker.get(ROOT, 'navigate'); worker.network[ROOT] = file('new', 'text/html');
    expect(await (await worker.get(ROOT, 'navigate')).text()).toBe('new');
    delete worker.network[ROOT];
    expect(await (await worker.get(ROOT, 'navigate')).text()).toBe('new');
  });
  it('never keeps an error or a start page under the name of a program file', async () => {
    const worker = start(); worker.network[ENTRY] = file('<!doctype html>', 'text/html');
    await worker.get(ENTRY); worker.network[ENTRY] = file('gone', 'text/javascript', 404);
    expect((await worker.get(ENTRY)).status).toBe(404);
    expect(programs(worker.stores).size).toBe(0);
    worker.network[ENTRY] = file('right');
    expect(await (await worker.get(ENTRY)).text()).toBe('right');
  });
  it('answers from the network when the device has no room', async () => {
    const worker = start({ full: true }); worker.network[ENTRY] = file('one');
    expect(await (await worker.get(ENTRY)).text()).toBe('one');
    expect(await (await worker.get(ENTRY)).text()).toBe('one');
  });
  it('keeps the newest 300 program files', async () => {
    const worker = start(), url = index => `${ROOT}assets/page-${String(index).padStart(8, '0')}.js`;
    for (let index = 0; index < 305; index += 1) { worker.network[url(index)] = file('x'); await worker.get(url(index)); }
    expect(programs(worker.stores).size).toBe(300);
    expect(programs(worker.stores).has(url(4))).toBe(false); expect(programs(worker.stores).has(url(304))).toBe(true);
  });
  it('leaves data files and names without a hash to the rules they had', async () => {
    const worker = start(), plain = ROOT + 'assets/logo.js';
    expect(await worker.get(ROOT + 'newsdata/sections_latest.json')).toBeUndefined();
    expect(await worker.get(ROOT + 'data/market_snapshot.json')).toBeUndefined();
    worker.network[plain] = file('a'); await worker.get(plain); worker.network[plain] = file('b');
    expect(await (await worker.get(plain)).text()).toBe('b');
  });
  it('clears its own older stores on an update, and nobody else’s', async () => {
    const worker = start(); worker.network[ENTRY] = file('one'); await worker.get(ENTRY);
    const own = [...worker.stores.keys()][0].replace('program-v1', 'v1-independent-release');
    worker.stores.set(own, new Map()); worker.stores.set('another-app', new Map());
    await worker.activate();
    expect(worker.stores.has(own)).toBe(false); expect(worker.stores.has('another-app')).toBe(true);
    expect(programs(worker.stores).size).toBe(1);
  });
});
