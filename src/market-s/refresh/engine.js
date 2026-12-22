/**
 * Refresh engine for the numbers Market_S reads itself.
 *
 * 1. Known values show at once, with their age.
 * 2. Only items that are due are fetched.
 * 3. At most 6 requests at a time, 2 per provider, 6 seconds each.
 * 4. Each item tries its sources in order. A failure never removes a value.
 * 5. A value must pass its checks. A doubtful jump needs a second source.
 * 6. Work stops while the page is hidden or offline, and slows after errors.
 */
import { safeGetJson, safeSetJson } from '../../data/safeStorage.js';

export const ENGINE_CACHE_KEY = 'newsapp.market-s.cache.v1';
export const MAX_PARALLEL = 6;
export const MAX_PER_PROVIDER = 2;
export const REQUEST_TIMEOUT_MS = 6_000;
export const MIN_MANUAL_GAP_MS = 15_000;
const FIRST_RETRY_MS = 30_000;
const MAX_RETRY_MS = 15 * 60_000;
const MAX_STORED_ITEMS = 60;

export class DoubtfulValue extends Error {
  constructor(message) { super(message); this.name = 'DoubtfulValue'; }
}

const EMPTY = Object.freeze({
  value: null, asOf: null, checkedAt: null, okAt: null, sourceId: null, sourceLabel: null,
  busy: false, error: null, failures: 0, fallback: false, retained: false, confirmedAt: null, disputed: null,
});

const STORED_FIELDS = ['value', 'asOf', 'checkedAt', 'okAt', 'sourceId', 'sourceLabel', 'fallback', 'confirmedAt', 'disputed'];

const isAbort = error => error?.name === 'AbortError';
const reasonText = error => {
  if (error?.name === 'TimeoutError') return 'no answer in time';
  if (error?.status) return 'answered with error ' + error.status;
  return String(error?.message || 'did not answer').slice(0, 160);
};

/** Runs jobs with a total limit, a limit per provider, and an optional gap between starts. */
export function createRequestQueue({
  clock = Date.now, setTimer = setTimeout, maxParallel = MAX_PARALLEL, maxPerProvider = MAX_PER_PROVIDER, gaps = {},
} = {}) {
  const waiting = [];
  const running = new Map();
  const lastStart = new Map();
  let total = 0;
  let timer = null;

  function pump() {
    let wait = Infinity;
    for (let index = 0; index < waiting.length && total < maxParallel;) {
      const job = waiting[index];
      if (job.signal?.aborted) {
        waiting.splice(index, 1);
        job.reject(job.signal.reason);
        continue;
      }
      const gap = (gaps[job.provider] ?? 0) - (clock() - (lastStart.get(job.provider) ?? -Infinity));
      if ((running.get(job.provider) ?? 0) >= maxPerProvider || gap > 0) {
        if (gap > 0) wait = Math.min(wait, gap);
        index += 1;
        continue;
      }
      waiting.splice(index, 1);
      start(job);
    }
    if (wait < Infinity && timer === null) {
      timer = setTimer(() => { timer = null; pump(); }, wait);
    }
  }

  function start(job) {
    total += 1;
    running.set(job.provider, (running.get(job.provider) ?? 0) + 1);
    lastStart.set(job.provider, clock());
    Promise.resolve().then(job.run).then(job.resolve, job.reject).finally(() => {
      total -= 1;
      running.set(job.provider, running.get(job.provider) - 1);
      pump();
    });
  }

  return {
    add(provider, run, signal) {
      return new Promise((resolve, reject) => {
        waiting.push({ provider, run, signal, resolve, reject });
        pump();
      });
    },
    size: () => ({ waiting: waiting.length, running: total }),
  };
}

function readStore(storage) {
  const saved = storage.get(ENGINE_CACHE_KEY);
  if (!saved || saved.version !== 1 || typeof saved.items !== 'object' || !saved.items) return { items: {}, sources: {} };
  const items = {};
  for (const [id, row] of Object.entries(saved.items)) {
    if (row && typeof row === 'object' && row.value != null && Number.isFinite(row.okAt)) {
      items[id] = { ...EMPTY, ...row, busy: false, error: null, failures: 0, retained: true };
    }
  }
  return { items, sources: saved.sources && typeof saved.sources === 'object' ? saved.sources : {} };
}

const browserStorage = { get: key => safeGetJson(key, null), set: (key, value) => safeSetJson(key, value) };

/**
 * describeItem(id) returns:
 *   { sources: [{ id, label, provider?, load({signal, now, held}) }],
 *     asOf(value), check?(value, {held, now}), agree?(a, b),
 *     nextDue(okAt), keep?: false, confirm?: { source, every, agree(a, b) } }
 * check() may throw DoubtfulValue: the value then needs a second source that agrees.
 */
export function createRefreshEngine({
  describeItem, clock = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  storage = browserStorage, queue = createRequestQueue({ clock, setTimer }),
  isVisible = () => true, isOnline = () => true, timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  const saved = readStore(storage);
  const items = new Map(Object.entries(saved.items));
  const sources = new Map(Object.entries(saved.sources));
  const watched = new Map();
  const flights = new Map();
  const manualAt = new Map();
  const listeners = new Set();
  let running = false;
  let timer = null;
  let saveTimer = null;
  let generation = 0;
  let snapshot = Object.freeze({ items: Object.fromEntries(items), sources: Object.fromEntries(sources) });

  function publish() {
    snapshot = Object.freeze({ items: Object.fromEntries(items), sources: Object.fromEntries(sources) });
    for (const listener of listeners) listener();
  }

  function save() {
    if (saveTimer !== null) return;
    saveTimer = setTimer(() => { saveTimer = null; saveNow(); }, 400);
  }
  function saveNow() {
    const rows = [...items].filter(([id, row]) => row.value != null && describeItem(id)?.keep !== false)
      .sort((a, b) => b[1].okAt - a[1].okAt).slice(0, MAX_STORED_ITEMS)
      .map(([id, row]) => [id, Object.fromEntries(STORED_FIELDS.map(field => [field, row[field]]))]);
    storage.set(ENGINE_CACHE_KEY, { version: 1, items: Object.fromEntries(rows), sources: Object.fromEntries(sources) });
  }

  const read = id => items.get(id) ?? EMPTY;
  function write(id, patch) { items.set(id, { ...read(id), ...patch }); publish(); }

  function noteSource(source, itemId, patch) {
    sources.set(source.id, { ...sources.get(source.id), label: source.label, item: itemId, ...patch });
  }

  function dueAt(id) {
    const state = read(id);
    if (state.failures > 0) {
      return (state.checkedAt ?? 0) + Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** (state.failures - 1));
    }
    if (state.okAt === null) return 0;
    return describeItem(id)?.nextDue(state.okAt, state) ?? Infinity;
  }

  async function callSource(source, context, signal) {
    return queue.add(source.provider ?? source.id, async () => {
      const deadline = new AbortController();
      const cancel = () => deadline.abort(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      let timerId;
      const late = new Promise((_, reject) => {
        timerId = setTimer(() => {
          const error = Object.assign(new Error('no answer in time'), { name: 'TimeoutError' });
          deadline.abort(error);
          reject(error);
        }, source.timeoutMs ?? timeoutMs);
      });
      try {
        return await Promise.race([source.load({ ...context, signal: deadline.signal }), late]);
      } finally {
        clearTimer(timerId);
        signal.removeEventListener('abort', cancel);
      }
    }, signal);
  }

  async function run(id, item, controller) {
    const { signal } = controller;
    const held = read(id).value;
    let doubtful = null;
    let lastError = null;
    for (const [index, source] of item.sources.entries()) {
      const startedAt = clock();
      try {
        const value = await callSource(source, { now: startedAt, held }, signal);
        signal.throwIfAborted();
        if (value == null) throw new Error('sent no usable data');
        const asOf = item.asOf(value);
        if (!Number.isFinite(asOf)) throw new Error('sent no date');
        if (asOf > clock() + 36 * 3_600_000) throw new Error('sent a date in the future');
        if (held != null && asOf < item.asOf(held)) throw new Error('sent older data than shown');
        try {
          item.check?.(value, { held, now: clock(), peek: other => read(other).value });
        } catch (error) {
          if (!(error instanceof DoubtfulValue)) throw error;
          if (doubtful && item.agree?.(doubtful.value, value)) {
            return { value: doubtful.value, source: doubtful.source, index: doubtful.index };
          }
          doubtful ??= { value, source, index };
          throw error;
        }
        if (doubtful && item.agree?.(doubtful.value, value)) {
          noteSource(doubtful.source, id, { okAt: clock(), error: null });
          return { value: doubtful.value, source: doubtful.source, index: doubtful.index };
        }
        noteSource(source, id, { okAt: clock(), error: null });
        return { value, source, index };
      } catch (error) {
        if (signal.aborted) throw error;
        if (isAbort(error)) throw error;
        lastError = error;
        noteSource(source, id, { failedAt: clock(), error: reasonText(error) });
      }
    }
    throw lastError ?? new Error('no source is set up');
  }

  function fetchItem(id) {
    if (flights.has(id)) return flights.get(id).promise;
    const item = describeItem(id);
    if (!item) return Promise.resolve(null);
    const controller = new AbortController();
    const startedIn = generation;
    write(id, { busy: true });
    const promise = run(id, item, controller).then(({ value, source, index }) => {
      if (startedIn !== generation) return null;
      const now = clock();
      write(id, {
        value, asOf: item.asOf(value), checkedAt: now, okAt: now, sourceId: source.id, sourceLabel: source.label,
        busy: false, error: null, failures: 0, fallback: index > 0, retained: false,
      });
      save();
      if (item.confirm && item.confirm.source.id !== source.id) confirmLater(id, item, value, controller.signal);
      return value;
    }).catch(error => {
      if (startedIn !== generation) return null;
      if (controller.signal.aborted || isAbort(error)) {
        write(id, { busy: false });
        return null;
      }
      const state = read(id);
      write(id, {
        busy: false, checkedAt: clock(), error: reasonText(error), failures: state.failures + 1,
        retained: state.value != null,
      });
      save();
      return null;
    }).finally(() => {
      if (flights.get(id)?.controller !== controller) return;
      flights.delete(id);
      arm();
    });
    flights.set(id, { promise, controller });
    return promise;
  }

  /** A quiet second opinion. It never replaces the value, it only says when two sources disagree. */
  async function confirmLater(id, item, value, signal) {
    const { source, every, agree } = item.confirm;
    if (clock() - (read(id).confirmedAt ?? -Infinity) < every) return;
    const startedIn = generation;
    try {
      const second = await callSource(source, { now: clock(), held: null }, signal);
      if (startedIn !== generation) return;
      noteSource(source, id, { okAt: clock(), error: null });
      write(id, { confirmedAt: clock(), disputed: agree(value, second) ? null : source.label });
      save();
    } catch (error) {
      if (startedIn !== generation || isAbort(error)) return;
      noteSource(source, id, { failedAt: clock(), error: reasonText(error) });
      publish();
    }
  }

  const active = () => running && isVisible() && isOnline();

  function arm() {
    if (timer !== null) { clearTimer(timer); timer = null; }
    if (!active()) return;
    const next = Math.min(...[...watched.keys()].filter(id => !flights.has(id)).map(dueAt));
    if (Number.isFinite(next)) timer = setTimer(() => { timer = null; checkDue(); }, Math.min(2 ** 31 - 1, Math.max(0, next - clock())));
  }

  /** The visible tab registers first, so its items are fetched first. */
  function checkDue() {
    if (!active()) return;
    const now = clock();
    for (const id of watched.keys()) if (!flights.has(id) && dueAt(id) <= now) fetchItem(id);
    arm();
  }

  return {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    getSnapshot: () => snapshot,
    read,

    watch(ids) {
      for (const id of ids) watched.set(id, (watched.get(id) ?? 0) + 1);
      checkDue();
      return () => {
        for (const id of ids) {
          const left = (watched.get(id) ?? 1) - 1;
          if (left > 0) { watched.set(id, left); continue; }
          watched.delete(id);
        }
        arm();
      };
    },

    /** The Refresh button: every watched item, at most once per 15 seconds each. */
    refresh(ids = [...watched.keys()]) {
      if (!isOnline()) return Promise.resolve([]);
      const now = clock();
      const jobs = [];
      for (const id of ids) {
        if (now - (manualAt.get(id) ?? -Infinity) < MIN_MANUAL_GAP_MS) continue;
        if (now - (read(id).okAt ?? -Infinity) < MIN_MANUAL_GAP_MS) continue;
        manualAt.set(id, now);
        jobs.push(fetchItem(id));
      }
      return Promise.all(jobs);
    },

    start() { running = true; checkDue(); },
    stop() {
      running = false;
      if (timer !== null) { clearTimer(timer); timer = null; }
      if (saveTimer !== null) { clearTimer(saveTimer); saveTimer = null; saveNow(); }
    },
    /** Call when the page becomes visible or comes back online. */
    wake() { checkDue(); },

    /** Clears cached prices only. Lists, holdings and notes live elsewhere. */
    clear() {
      generation += 1;
      for (const { controller } of flights.values()) controller.abort();
      flights.clear();
      items.clear();
      sources.clear();
      manualAt.clear();
      storage.set(ENGINE_CACHE_KEY, { version: 1, items: {}, sources: {} });
      publish();
      checkDue();
    },
  };
}
