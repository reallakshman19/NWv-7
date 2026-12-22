import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DoubtfulValue, ENGINE_CACHE_KEY, createRefreshEngine, createRequestQueue } from './engine.js';

const START = Date.parse('2026-12-22T08:00:00Z');
const MINUTE = 60_000;

const memory = (initial = {}) => {
  const store = new Map(Object.entries(initial));
  return { get: key => store.get(key) ?? null, set: (key, value) => store.set(key, structuredClone(value)), store };
};
/** An item whose sources are plain functions. Values look like { n, at }. */
const item = (sources, extra = {}) => ({
  sources: sources.map((load, index) => ({ id: 's' + (index + 1), label: 'Source ' + (index + 1), load })),
  asOf: value => value.at, nextDue: okAt => okAt + MINUTE, ...extra,
});
const settle = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); };

describe('refresh engine', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(START); });
  afterEach(() => vi.useRealTimers());

  it('first open: fetches what is watched and shows its source and time', async () => {
    const load = vi.fn(async () => ({ n: 1, at: START - 5_000 }));
    const engine = createRefreshEngine({ describeItem: () => item([load]), storage: memory() });
    engine.watch(['a']);
    expect(load).not.toHaveBeenCalled();
    engine.start();
    expect(engine.read('a').busy).toBe(true);
    await settle();
    expect(engine.read('a')).toMatchObject({ value: { n: 1 }, asOf: START - 5_000, sourceLabel: 'Source 1', busy: false, fallback: false, error: null });
  });

  it('reload: shows the kept value at once and does not fetch before it is due', async () => {
    const storage = memory();
    const load = vi.fn(async () => ({ n: 1, at: START }));
    const first = createRefreshEngine({ describeItem: () => item([load]), storage });
    first.watch(['a']); first.start();
    await settle(500);
    first.stop();
    const second = createRefreshEngine({ describeItem: () => item([load]), storage });
    expect(second.read('a')).toMatchObject({ value: { n: 1 }, retained: true });
    second.watch(['a']); second.start();
    await settle(MINUTE - 1_000);
    expect(load).toHaveBeenCalledTimes(1);
    await settle(1_000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('a damaged cache is ignored', () => {
    for (const bad of [{ version: 1, items: null }, { version: 9, items: { a: { value: 1, okAt: 1 } } }, 'x', { version: 1, items: { a: { value: null, okAt: 1 }, b: 7 } }]) {
      const engine = createRefreshEngine({ describeItem: () => item([]), storage: memory({ [ENGINE_CACHE_KEY]: bad }) });
      expect(engine.read('a').value).toBeNull();
    }
  });

  it('falls back in order and says so', async () => {
    const engine = createRefreshEngine({
      describeItem: () => item([async () => { throw Object.assign(new Error('x'), { status: 503 }); }, async () => ({ n: 2, at: START })]), storage: memory(),
    });
    engine.watch(['a']); engine.start();
    await settle();
    expect(engine.read('a')).toMatchObject({ value: { n: 2 }, sourceId: 's2', fallback: true, error: null });
    expect(engine.getSnapshot().sources.s1.error).toBe('answered with error 503');
  });

  it('slow source: gives up after 6 seconds and uses the next one', async () => {
    const slow = vi.fn(({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
    const engine = createRefreshEngine({ describeItem: () => item([slow, async () => ({ n: 2, at: START })]), storage: memory() });
    engine.watch(['a']); engine.start();
    await settle(5_900);
    expect(engine.read('a').busy).toBe(true);
    await settle(200);
    expect(engine.read('a')).toMatchObject({ value: { n: 2 }, busy: false });
    expect(engine.getSnapshot().sources.s1.error).toBe('no answer in time');
  });

  it('a failure keeps the old value and slows down', async () => {
    let up = true;
    const load = vi.fn(async () => { if (!up) throw new Error('down'); return { n: 1, at: START }; });
    const engine = createRefreshEngine({ describeItem: () => item([load]), storage: memory() });
    engine.watch(['a']); engine.start();
    await settle();
    up = false;
    await settle(MINUTE);
    expect(engine.read('a')).toMatchObject({ value: { n: 1 }, error: 'down', failures: 1, retained: true });
    await settle(29_000); expect(load).toHaveBeenCalledTimes(2);
    await settle(1_000); expect(load).toHaveBeenCalledTimes(3);
    await settle(59_000); expect(load).toHaveBeenCalledTimes(3);
    await settle(1_000); expect(load).toHaveBeenCalledTimes(4);
  });

  it('wrong date: refuses older data than shown, future dates and missing dates', async () => {
    const answers = [{ n: 1, at: START }, { n: 2, at: START - MINUTE }, { n: 3, at: START + 3 * 86_400_000 }, { n: 4, at: NaN }];
    const engine = createRefreshEngine({ describeItem: () => item([async () => answers.shift()]), storage: memory() });
    engine.watch(['a']); engine.start();
    await settle();
    for (const reason of ['older data', 'in the future', 'no date']) {
      await engine.refresh(['a']); // too soon, ignored
      vi.setSystemTime(Date.now() + 20 * MINUTE);
      await engine.refresh(['a']);
      expect(engine.read('a').value.n).toBe(1);
      expect(engine.read('a').error).toContain(reason);
    }
  });

  const jumpy = sources => item(sources, {
    check: (value, { held }) => { if (held && Math.abs(value.n / held.n - 1) > 0.2) throw new DoubtfulValue('jumped'); },
    agree: (a, b) => Math.abs(a.n / b.n - 1) < 0.02,
  });
  const jump = async second => {
    let n = 100;
    const engine = createRefreshEngine({ describeItem: () => jumpy([async () => ({ n, at: Date.now() }), async () => second]), storage: memory() });
    engine.watch(['a']); engine.start();
    await settle();
    n = 200;
    vi.setSystemTime(Date.now() + 20_000);
    if (second) second.at = Date.now();
    await engine.refresh(['a']);
    return engine.read('a');
  };
  it('impossible jump: refused when no second source confirms it', async () => {
    expect(await jump(null)).toMatchObject({ value: { n: 100 }, retained: true });
  });
  it('a real jump is accepted when a second source agrees', async () => {
    expect(await jump({ n: 201 })).toMatchObject({ value: { n: 200 }, sourceId: 's1', error: null });
  });
  it('a normal second source wins over a jumping first one', async () => {
    expect(await jump({ n: 101 })).toMatchObject({ value: { n: 101 }, sourceId: 's2', fallback: true });
  });

  it('stops while hidden or offline and catches up afterwards', async () => {
    let visible = true, online = true;
    const load = vi.fn(async () => ({ n: 1, at: START }));
    const engine = createRefreshEngine({ describeItem: () => item([load]), storage: memory(), isVisible: () => visible, isOnline: () => online });
    engine.watch(['a']); engine.start();
    await settle();
    visible = false;
    await settle(10 * MINUTE);
    expect(load).toHaveBeenCalledTimes(1);
    visible = true; online = false; engine.wake();
    await settle(MINUTE);
    await engine.refresh();
    expect(load).toHaveBeenCalledTimes(1);
    online = true; engine.wake();
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('the Refresh button works at most once per 15 seconds per item', async () => {
    const load = vi.fn(async () => ({ n: 1, at: Date.now() }));
    const engine = createRefreshEngine({ describeItem: () => item([load]), storage: memory() });
    engine.watch(['a']); engine.start();
    await settle(14_000);
    await engine.refresh();
    expect(load).toHaveBeenCalledTimes(1);
    await settle(1_000);
    await Promise.all([engine.refresh(), engine.refresh()]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('items nobody looks at are not refreshed', async () => {
    const load = vi.fn(async () => ({ n: 1, at: START }));
    const engine = createRefreshEngine({ describeItem: () => item([load]), storage: memory() });
    engine.start();
    const leave = engine.watch(['a']);
    await settle();
    leave();
    await settle(10 * MINUTE);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reports when a second source disagrees, without replacing the value', async () => {
    const confirm = { source: { id: 'c', label: 'Checker', load: async () => ({ n: 9, at: START }) }, every: MINUTE, agree: (a, b) => a.n === b.n };
    const engine = createRefreshEngine({ describeItem: () => item([async () => ({ n: 1, at: START })], { confirm }), storage: memory() });
    engine.watch(['a']); engine.start();
    await settle();
    expect(engine.read('a')).toMatchObject({ value: { n: 1 }, disputed: 'Checker' });
  });

  it('clearing cached prices drops late answers and fetches again', async () => {
    let answer;
    const load = vi.fn(() => new Promise(resolve => { answer = resolve; }));
    const storage = memory();
    const engine = createRefreshEngine({ describeItem: () => item([load]), storage });
    engine.watch(['a']); engine.start();
    await settle();
    const late = answer;
    engine.clear();
    await settle();
    late({ n: 1, at: START });
    await settle();
    expect(engine.read('a').value).toBeNull();
    answer({ n: 2, at: START });
    await settle();
    expect(engine.read('a').value.n).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('request queue', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(START); });
  afterEach(() => vi.useRealTimers());

  it('runs at most 6 at a time and 2 per provider', async () => {
    const queue = createRequestQueue();
    let now = 0, most = 0;
    const per = {}, mostPer = {};
    const job = provider => queue.add(provider, async () => {
      now += 1; per[provider] = (per[provider] ?? 0) + 1;
      most = Math.max(most, now); mostPer[provider] = Math.max(mostPer[provider] ?? 0, per[provider]);
      await new Promise(resolve => setTimeout(resolve, 100));
      now -= 1; per[provider] -= 1;
    });
    const all = Promise.all(['a', 'b', 'c', 'd', 'e'].flatMap(name => [job(name), job(name), job(name)]));
    await settle(5_000);
    await all;
    expect(most).toBe(6);
    expect(Math.max(...Object.values(mostPer))).toBe(2);
  });

  it('spaces out requests to a provider that refuses bursts', async () => {
    const queue = createRequestQueue({ gaps: { slow: 1_000 } });
    const starts = [];
    const all = Promise.all([1, 2, 3].map(() => queue.add('slow', async () => { starts.push(Date.now() - START); })));
    await settle(5_000);
    await all;
    expect(starts).toEqual([0, 1_000, 2_000]);
  });

  it('forgets cancelled requests', async () => {
    const queue = createRequestQueue({ maxParallel: 1 });
    const cancel = new AbortController();
    const run = vi.fn();
    const first = queue.add('a', () => new Promise(resolve => setTimeout(resolve, 10)));
    const second = queue.add('a', run, cancel.signal);
    cancel.abort();
    await Promise.all([settle(20), first, expect(second).rejects.toThrow()]);
    expect(run).not.toHaveBeenCalled();
  });
});
