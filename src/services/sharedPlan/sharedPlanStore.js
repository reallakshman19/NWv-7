import { ownServiceUrl } from '../followingSchedule.js';
import { lockPlan, newPlanCode, openPlanCode, readPlanCode, unlockPlan } from './sharedPlanCode.js';
import { FORGET_REMOVED, MAX_SHARED_ITEMS, addSharedItem, changeSharedItem, countSharedItems, mergeSharedPlans, newSharedPlan, readSharedPlan, renameSharedPlan, tidySharedPlan, validSharedChanges } from './sharedPlanDoc.js';

export const SHARED_PLAN_KEY = 'newsapp.planner.shared.v1';
/** Empty unless the site was built with an address, which keeps the whole feature out. */
export const sharedPlanUrl = (address = import.meta.env.VITE_SHARED_PLAN_URL) => ownServiceUrl(address);

const MESSAGES = {
  missing: 'No shared plan was found for this code.',
  closed: 'This shared plan was closed, or its link was changed. Ask for the new link.',
  conflict: 'Others are changing the plan right now. Try again in a moment.',
  large: 'The shared plan is too large to save. Remove some items or shorten long notes.',
  full: 'The storage has reached its limit of shared plans.',
  offline: 'No connection to the shared plan. Try again when you are online.',
  refused: 'The storage does not accept this site.',
  damaged: 'The shared plan could not be read.',
  newer: 'This plan was saved by a newer version of the app. Reload the app here, then try again.',
  unsupported: 'This browser cannot open shared plans.',
  storage: 'This phone could not save the plan. Free some space, then try again.',
};
const failure = (reason, extra) => Object.assign(new Error(reason), { reason, ...extra });
export const sharedPlanMessage = reason => MESSAGES[reason] || 'The shared plan is not answering. Try again in a moment.';

const same = (a, b) => JSON.stringify(mergeSharedPlans(a, a)) === JSON.stringify(mergeSharedPlans(b, b));
const randomMark = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
const TRIES = 6;
const NOT_VALID = { ok: false, error: 'Some details are too long or not valid.' };

export function createSharedPlanStore({ url = sharedPlanUrl(), storage = window.localStorage, fetcher = (...args) => fetch(...args), now = Date.now, pause = ms => new Promise(done => setTimeout(done, ms)) } = {}) {
  const listeners = new Set();
  let state = load();
  let running = null;
  let again = false;

  function load() {
    try {
      const saved = JSON.parse(storage.getItem(SHARED_PLAN_KEY));
      const code = readPlanCode(saved?.code);
      // An unreadable copy keeps its code, so the plan can be fetched again.
      return code ? { ...saved, code, plan: readSharedPlan(saved.plan).plan || null } : null;
    } catch { return null; }
  }
  function show(next) { state = next; for (const listener of listeners) listener(); }
  function save(next) {
    try {
      if (next) storage.setItem(SHARED_PLAN_KEY, JSON.stringify({ ...next, problem: undefined }));
      else storage.removeItem(SHARED_PLAN_KEY);
    } catch { throw failure('storage'); }
    show(next);
  }
  // Another tab of this browser may have changed the stored copy.
  function reload() { const next = load(); show(next && state?.problem ? { ...next, problem: state.problem } : next); return state; }

  async function call(action, { address }, body) {
    let response;
    try {
      response = await fetcher(url, { method: 'POST', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(12_000),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, address, ...body }) });
    } catch { throw failure('offline'); }
    const answer = await response.json().catch(() => null);
    if (response.ok && answer?.version) return answer;
    // Only the service's own words count. A paused or missing site can answer 404 too.
    throw failure(MESSAGES[answer?.code] ? answer.code : 'busy', { mark: answer?.mark });
  }
  async function unlock(keys, data) {
    let value;
    try { value = await unlockPlan(keys, data); } catch { throw failure('damaged'); }
    const { plan, error } = readSharedPlan(value);
    if (error) throw failure(error);
    return plan;
  }

  /** Bring `plan` and the stored copy together. Every write names the copy it is based on; if
   *  someone else was faster, their change is fetched and merged before trying again. */
  async function exchange(keys, plan, { version, pending = true, create = false } = {}) {
    for (let attempt = 1; ; attempt++) {
      let found = null;
      try { found = await call('read', keys, { version }); } catch (error) { if (!create || error.reason !== 'missing') throw error; }
      const unchanged = found && found.data === undefined;
      if (unchanged && !pending) return { plan, version };
      const remote = found && !unchanged ? await unlock(keys, found.data) : null;
      const merged = tidySharedPlan(remote ? (plan ? mergeSharedPlans(remote, plan) : remote) : plan, now());
      if (remote && same(merged, remote)) return { plan: merged, version: found.version };
      try {
        return { plan: merged, version: (await call('write', keys, { version: found?.version, data: await lockPlan(keys, merged) })).version };
      } catch (error) {
        if (error.reason !== 'conflict' || attempt === TRIES) throw error;
        await pause(40 + Math.random() * 160 * attempt);
      }
    }
  }

  /** Store a result without losing a change made on this phone while waiting. */
  function settle(result, changes = {}) {
    const current = reload();
    if (!current) return;
    const plan = current.plan ? mergeSharedPlans(current.plan, result.plan) : result.plan;
    const pending = !same(tidySharedPlan(plan, now()), result.plan);
    if (pending) again = true;
    save({ ...current, ...changes, plan, version: result.version, syncedAt: now(), pending, ended: undefined, problem: '' });
  }

  async function syncOnce() {
    const before = reload();
    if (!before?.plan || before.ended) return;
    const { code } = before;
    try {
      const away = now() - before.syncedAt > FORGET_REMOVED;
      const result = await exchange(await openPlanCode(code), away ? null : before.plan, { version: away ? undefined : before.version, pending: before.pending });
      if (reload()?.code === code) settle(result);
    } catch (error) {
      const current = reload();
      if (current?.code !== code) return;
      if (error.reason === 'closed' && current.closing && current.closing === error.mark) { await finishMove(current.nextCode); return; }
      if (['closed', 'missing'].includes(error.reason)) save({ ...current, ended: error.reason, problem: '' });
      else show({ ...current, problem: error.reason || 'busy' });
    }
  }
  function sync() {
    if (running) { again = true; return running; }
    running = (async () => {
      let rounds = 0;
      do {
        again = false;
        try { await syncOnce(); } catch (error) { if (state) show({ ...state, problem: error.reason || 'busy' }); }
      } while (again && !state?.problem && ++rounds < 5);
    })().finally(() => { running = null; });
    return running;
  }

  async function finishMove(nextCode, plan = state.plan) {
    settle(await exchange(await openPlanCode(nextCode), plan, { create: true }), { code: nextCode, nextCode: undefined, closing: undefined });
  }

  function edit(change) {
    const current = reload();
    if (!current?.plan || current.ended) return { ok: false, error: sharedPlanMessage('closed') };
    const plan = change(current.plan);
    if (plan === current.plan) return { ok: true };
    try { save({ ...current, plan, pending: true }); } catch (error) { return { ok: false, error: sharedPlanMessage(error.reason) }; }
    void sync();
    return { ok: true };
  }
  // Steps the reader waits for: they succeed, or say why not and change nothing.
  const step = action => async (...args) => {
    try { await running; await action(...args); return { ok: true }; } catch (error) { return { ok: false, reason: error.reason, error: sharedPlanMessage(error.reason) }; }
  };

  return {
    get: () => state,
    subscribe(listener) {
      const other = event => { if (event.key === SHARED_PLAN_KEY) reload(); };
      listeners.add(listener);
      window.addEventListener('storage', other);
      return () => { listeners.delete(listener); window.removeEventListener('storage', other); };
    },
    sync,
    add(values) {
      if (state?.plan && countSharedItems(state.plan) >= MAX_SHARED_ITEMS) return { ok: false, error: `A shared plan holds up to ${MAX_SHARED_ITEMS} items. Remove some old ones first.` };
      if (!validSharedChanges(values)) return NOT_VALID;
      let id;
      const result = edit(plan => { const added = addSharedItem(plan, { ...values, by: state.me || '' }, now()); id = added.id; return added.plan; });
      return { ...result, id };
    },
    change: (id, changes) => (!validSharedChanges(changes) ? NOT_VALID : edit(plan => changeSharedItem(plan, id, changes, now()))),
    rename: name => edit(plan => renameSharedPlan(plan, name, now())),
    setMe(me) { try { save({ ...reload(), me }); return { ok: true }; } catch (error) { return { ok: false, error: sharedPlanMessage(error.reason) }; } },
    /** Start a plan, or start again from the copy on this phone after the old one was closed. */
    start: step(async ({ name, me = '', plan = newSharedPlan(name, now()) }) => {
      const code = newPlanCode();
      const result = await exchange(await openPlanCode(code), plan, { create: true });
      save({ code, me, ...result, syncedAt: now(), pending: false });
    }),
    join: step(async ({ code: typed, me = '' }) => {
      const code = readPlanCode(typed);
      if (!code) throw failure('missing');
      const keys = await openPlanCode(code);
      const found = await call('read', keys);
      const remote = await unlock(keys, found.data);
      const mine = reload()?.plan;
      // The same plan under a new link: keep what this phone had not sent yet.
      const plan = mine?.id === remote.id ? mergeSharedPlans(mine, remote) : remote;
      save({ code, me, plan, version: found.version, syncedAt: now(), pending: !same(plan, remote) });
      if (state.pending) void sync();
    }),
    /** Move the plan to a new code and close the old one, so the old link stops working. */
    changeLink: step(async () => {
      const current = reload();
      const nextCode = current.nextCode || newPlanCode(), mark = current.closing || randomMark();
      save({ ...current, nextCode, closing: mark });
      const old = await openPlanCode(current.code);
      for (let attempt = 1; ; attempt++) {
        let latest;
        try { latest = await exchange(old, state.plan); }
        catch (error) {
          if (error.reason === 'closed' && error.mark === mark) return finishMove(nextCode);
          if (error.reason === 'closed') save({ ...reload(), nextCode: undefined, closing: undefined, ended: 'closed' });
          throw error;
        }
        const moved = await exchange(await openPlanCode(nextCode), latest.plan, { create: true });
        try { await call('close', old, { version: latest.version, mark }); }
        catch (error) { if (error.reason === 'conflict' && attempt < TRIES) continue; throw error; }
        return settle(moved, { code: nextCode, nextCode: undefined, closing: undefined });
      }
    }),
    closeForAll: step(async () => {
      const keys = await openPlanCode(reload().code);
      for (let attempt = 1; ; attempt++) {
        try { await call('close', keys, { version: (await call('read', keys)).version, mark: randomMark() }); break; }
        catch (error) {
          if (['closed', 'missing'].includes(error.reason)) break;
          if (error.reason !== 'conflict' || attempt === TRIES) throw error;
        }
      }
      save(null);
    }),
    leave() { try { save(null); return { ok: true }; } catch (error) { return { ok: false, error: sharedPlanMessage(error.reason) }; } },
  };
}

const SECOND = 1000;
export const CHECK_EVERY = 30 * SECOND;
export const CHECK_RARELY = 300 * SECOND;
export const LEFT_ALONE = 600 * SECOND;
/** How long to wait before looking for others' changes again. An open but unused page and a failing service are asked rarely. */
export function nextCheck({ unused = 0, failures = 0 } = {}) {
  return unused > LEFT_ALONE ? CHECK_RARELY : Math.min(CHECK_RARELY, CHECK_EVERY * 2 ** Math.min(failures, 5));
}
