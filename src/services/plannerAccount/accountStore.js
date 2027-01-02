import plannerStorage, { isPlannerStorageSuccess } from '../../utils/plannerStorage.js';
import { MAX_ITEMS, countPlanItems, parsePlannerTransfer } from '../plannerTransfer.js';
import { failure } from './accountAuth.js';
import { ACCOUNT_KEY } from './accountOption.js';
import { EMPTY, accountDocument, accountPart, mergeAccountPlans, sameAccountPlan, withAccountPart } from './accountPlan.js';

const MESSAGES = {
  signin: 'Sign in again to save this plan in your account. Everything stays on this device meanwhile.',
  password: 'This email and password do not match an account.',
  unconfirmed: 'Open the link in the mail from Netlify first, then sign in.',
  taken: 'There is already an account for this email. Sign in, or choose a new password.',
  invited: 'New accounts are by invitation. Ask the person who runs this site.',
  often: 'Too many tries. Wait 15 minutes, then try again.',
  other: 'This device is signed in to another account. Sign out there first.',
  offline: 'No connection. Try again when you are online.',
  conflict: 'Another device is saving right now. Try again in a moment.',
  large: 'This plan is too large for an account. Remove some old items or long notes. It is still saved on this device.',
  full: 'There is no room for more accounts on this site. Your plan is still saved on this device.',
  refused: 'The accounts do not accept this site.',
  damaged: 'The plan in the account could not be read. The plan on this device has not changed.',
  storage: 'This device could not save the plan. Free some space, then try again.',
  unsent: 'Some changes are not in your account yet, so nothing was removed. Go online and try again, or keep the plan here.',
};
export const accountMessage = reason => MESSAGES[reason] || 'The accounts are not answering. Try again in a moment. Your plan is safe on this device.';
// Only these need the person. The rest settles by itself.
export const needsPerson = reason => ['signin', 'large', 'full', 'damaged', 'storage'].includes(reason);

const TRIES = 6;
const ANSWERS = new Set(['signin', 'conflict', 'large', 'full', 'refused', 'missing']);

/** A Planner account on this device. Signing in is always the person's own step, and the plan always stays usable here. */
export function createAccountStore({ url, auth, planner = plannerStorage, storage = window.localStorage, fetcher = (...args) => fetch(...args), now = Date.now, pause = ms => new Promise(done => setTimeout(done, ms)) }) {
  const listeners = new Set();
  let state = { link: load(), choice: null, problem: '' };
  let running = null, again = false;

  function load() {
    try { const link = JSON.parse(storage.getItem(ACCOUNT_KEY)); return link?.id ? link : null; } catch { return null; }
  }
  function show(changes) { state = { ...state, ...changes }; for (const listener of listeners) listener(); }
  function saveLink(link) {
    try { if (link) storage.setItem(ACCOUNT_KEY, JSON.stringify(link)); else storage.removeItem(ACCOUNT_KEY); } catch { throw failure('storage'); }
    show({ link });
  }
  function readDevice() { try { return planner.readStored(); } catch { throw failure('storage'); } }
  function writeDevice(next) { if (!isPlannerStorageSuccess(planner.replaceStored(next))) throw failure('storage'); }

  async function call(action, body, renew = false) {
    const pass = await auth.pass(renew);
    let response;
    try {
      response = await fetcher(`${url}/api/planner-account`, { method: 'POST', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(15_000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${pass}` }, body: JSON.stringify({ action, ...body }) });
    } catch { throw failure('offline'); }
    const answer = await response.json().catch(() => null);
    if (response.ok && (answer?.version || answer?.deleted)) return answer;
    // This device's clock may be slow, so that an ended pass still looks valid here. Renew it once.
    if (answer?.code === 'signin' && !renew) return call(action, body, true);
    // Only the service's own words count. A paused or missing site can answer 404 too.
    throw failure(ANSWERS.has(answer?.code) ? answer.code : 'busy');
  }
  async function readAccount(version) {
    let found;
    try { found = await call('read', { version }); } catch (error) { if (error.reason === 'missing') return null; throw error; }
    if (!found.data) return { version: found.version };
    const read = parsePlannerTransfer(JSON.stringify(found.data));
    if (!read.ok) throw failure('damaged');
    return { version: found.version, copy: { plan: read.plan, dismissed: read.dismissed } };
  }

  /** Bring this device and the account together. */
  async function exchange() {
    for (let attempt = 1; ; attempt++) {
      const { link } = state;
      if (link.swap) return swap(link);
      const found = await readAccount(link.base ? link.version : undefined);
      const there = found ? found.copy || link.base : EMPTY;
      const stored = readDevice();
      const here = accountPart(stored);
      // A plan that vanished from either side was lost, not emptied by hand: a plan emptied by hand is still stored.
      const base = found && stored.present ? link.base : null;
      const sent = accountPart(mergeAccountPlans({ base, here, there }));
      if (countPlanItems(sent.plan) > MAX_ITEMS) throw failure('large');
      let version = found?.version;
      if (!found || !sameAccountPlan(sent, there)) {
        try { version = (await call('write', { version, data: accountDocument(sent, now()) })).version; } catch (error) {
          if (error.reason !== 'conflict' || attempt === TRIES) throw error;
          await pause(40 + Math.random() * 160 * attempt);
          continue;
        }
      }
      return settle(link.id, { version, sent, here });
    }
  }

  /** Show the account's plan and set the device's own aside. Done again after a crash, it finds which of the two is shown. */
  async function swap(link) {
    const found = await readAccount();
    const copy = found?.copy || EMPTY, { plan, dismissed } = readDevice(), shown = { plan, dismissed };
    const done = { ...link, swap: undefined, aside: link.aside || shown };
    if (!link.aside || sameAccountPlan(accountPart(shown), accountPart(link.aside))) {
      saveLink({ ...link, aside: shown });
      writeDevice(copy);
      saveLink({ ...done, base: found ? copy : null, version: found?.version, syncedAt: now() });
    } else saveLink(done);
    again = true;
  }

  /** Store a result without losing a change made here while waiting. The plan is
   *  written before the remembered copy: after a crash in between, nothing looks removed. */
  function settle(id, { version, sent, here }) {
    const link = load();
    if (link?.id !== id) return;
    const stored = readDevice();
    const latest = accountPart(stored);
    const merged = mergeAccountPlans({ base: here, here: latest, there: sent });
    if (!sameAccountPlan(merged, latest)) writeDevice(withAccountPart(stored, merged));
    if (!sameAccountPlan(merged, sent)) again = true;
    saveLink({ ...link, version, base: { plan: sent.plan, dismissed: sent.dismissed }, syncedAt: now(), left: latest.left });
    show({ problem: '' });
  }

  function sync() {
    if (running) { again = true; return running; }
    running = (async () => {
      let rounds = 0;
      do {
        again = false;
        show({ link: load() });
        if (!state.link) return;
        try { await exchange(); } catch (error) { show({ problem: error.reason || 'busy' }); return; }
      } while (again && ++rounds < 5);
    })().finally(() => { running = null; });
    return running;
  }

  /** Whether the account already has everything on this device. */
  function isSaved() {
    const { link } = state;
    try { return Boolean(link?.base) && sameAccountPlan(accountPart(readDevice()), link.base); } catch { return false; }
  }

  // Steps the person waits for: they succeed, or say why not and change nothing.
  const step = action => async (...args) => {
    try { await running; return { ok: true, ...await action(...args) }; } catch (error) { return { ok: false, reason: error.reason || 'busy', error: accountMessage(error.reason) }; }
  };

  function open(link) {
    saveLink(link);
    show({ choice: null, problem: '' });
    return sync();
  }

  return {
    get: () => state,
    isSaved,
    subscribe(listener) {
      const other = event => { if (event.key === ACCOUNT_KEY) show({ link: load() }); };
      listeners.add(listener);
      window.addEventListener('storage', other);
      return () => { listeners.delete(listener); window.removeEventListener('storage', other); };
    },
    sync,
    canSignUp: step(async () => ({ open: await auth.canSignUp() })),
    signUp: step((email, password) => auth.signUp(email, password)),
    resetPassword: step(email => auth.resetPassword(email)),
    signIn: step(async (email, password) => {
      const person = await auth.signIn(email, password);
      const link = load();
      if (link && link.id !== person.id) { auth.signOut(); throw failure('other'); }
      if (link) { show({ problem: '' }); await sync(); return; }
      // A plan that is already here is never sent or replaced without asking.
      const count = countPlanItems(readDevice().plan);
      if (!count) { await open({ ...person, base: null }); return; }
      try { show({ choice: { ...person, here: count, there: countPlanItems((await readAccount())?.copy.plan) } }); }
      catch (error) { auth.signOut(); throw error; }
    }),
    /** The plan that was here before: put it into the account, or set it aside until signing out. */
    choose: step(async ({ add }) => {
      const { choice } = state;
      const person = { id: choice.id, email: choice.email };
      await open({ ...person, base: null, ...(add ? null : { swap: true }) });
    }),
    cancelChoice() { auth.signOut(); show({ choice: null }); },
    /** Leaves the plan on the device unless asked to remove it, and never removes what the account does not have. */
    signOut: step(async ({ remove = false } = {}) => {
      const { link } = state;
      if (!link) return;
      if (remove && !isSaved()) { await sync(); if (!isSaved()) throw failure('unsent'); }
      if (remove) writeDevice(link.aside || EMPTY);
      else if (link.aside) putBack(link.aside);
      auth.signOut();
      saveLink(null);
      show({ problem: '' });
    }),
    /** Ends the account and everything stored in it. The plan on this device stays. */
    deleteAccount: step(async () => {
      const { link } = state;
      await call('delete');
      if (link.aside) putBack(link.aside);
      auth.signOut();
      saveLink(null);
      show({ problem: '' });
    }),
  };

  // Both plans stay: the one set aside, and the one from the account.
  function putBack(aside) {
    const stored = readDevice();
    writeDevice(withAccountPart(stored, mergeAccountPlans({ base: null, here: accountPart(stored), there: accountPart(aside) })));
  }
}
