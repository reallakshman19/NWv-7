import { stableStringify } from '../../data/dataEnvelope.js';
import { getSavedPlanIdentity } from '../../utils/plannerStorage.js';
import { buildPlannerTransfer, cleanPlanRow, isPlanDay } from '../plannerTransfer.js';

// How a personal plan on several devices becomes one. Each device remembers
// the copy it last shared with the account. Against that copy it can tell what
// changed here and what changed elsewhere, so both stay, and it can tell a
// removed item from one this device has not seen yet.
export const EMPTY = Object.freeze({ plan: {}, dismissed: [] });
const MAX_DISMISSED = 5000;
// A move to another day changes these together.
const DAY_FIELDS = ['planDate', 'plannerDayChosen', 'plannerFirstDate'];

const same = (a, b) => stableStringify(a) === stableStringify(b);
const rowsOf = plan => Object.entries(plan).flatMap(([date, rows]) => rows.map(item => ({ date, item })));
const changedAt = ({ item }) => Date.parse(item.planUpdatedAt || item.updatedAt || '') || 0;

/** The same key for the same saved item in every copy. An item saved on two days counts once for each day. */
function keyed(plans) {
  const repeated = new Set();
  for (const plan of plans) {
    const seen = new Set();
    for (const { date, item } of rowsOf(plan)) {
      const id = getSavedPlanIdentity(item, date);
      if (seen.has(id)) repeated.add(id);
      seen.add(id);
    }
  }
  return plans.map(plan => {
    const rows = new Map();
    for (const row of rowsOf(plan)) {
      const id = getSavedPlanIdentity(row.item, row.date);
      let key = repeated.has(id) ? `${id}@${row.date}` : id;
      while (rows.has(key)) key += '+';
      rows.set(key, row);
    }
    return rows;
  });
}

const dayOf = row => row && [row.date, ...DAY_FIELDS.map(field => row.item[field] ?? null)];

/** Two copies of one item. A detail changed in one place is taken from there. Changed in both, the later edit wins. */
function mergeRow(base, here, there) {
  const laterHere = changedAt(here) !== changedAt(there) ? changedAt(here) > changedAt(there) : stableStringify(here) > stableStringify(there);
  const pick = (was, a, b) => (same(a, b) || same(b, was) ? a : same(a, was) ? b : laterHere ? a : b);
  const item = {};
  for (const field of new Set([...Object.keys(there.item), ...Object.keys(here.item)])) {
    if (DAY_FIELDS.includes(field)) continue;
    const value = pick(base?.item[field], here.item[field], there.item[field]);
    if (value !== undefined) item[field] = value;
  }
  const day = pick(dayOf(base), dayOf(here), dayOf(there));
  DAY_FIELDS.forEach((field, i) => { if (day[i + 1] !== null) item[field] = day[i + 1]; });
  const latest = [here, there].sort((a, b) => changedAt(b) - changedAt(a))[0].item.planUpdatedAt;
  if (latest) item.planUpdatedAt = latest;
  return { date: day[0], item };
}

/** Without `base` nothing counts as removed: everything from both copies stays. */
export function mergeAccountPlans({ base, here, there }) {
  const [was, a, b] = keyed([base?.plan || {}, here.plan, there.plan]);
  const plan = {};
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const old = was.get(key), mine = a.get(key), theirs = b.get(key);
    // Removed in one place. It stays only if it was changed in the other since.
    if (old && (!mine || !theirs) && same(old, mine || theirs)) continue;
    const row = !theirs || (mine && (same(mine, theirs) || same(old, theirs))) ? mine
      : !mine || same(old, mine) ? theirs : mergeRow(old, mine, theirs);
    (plan[row.date] ||= []).push(row.item);
  }
  const known = new Set(base?.dismissed), mine = new Set(here.dismissed), theirs = new Set(there.dismissed);
  const dismissed = [...new Set([...mine, ...theirs])].filter(id => (mine.has(id) && theirs.has(id)) || !known.has(id));
  return { plan, dismissed };
}

export function sameAccountPlan(a, b) {
  const [x, y] = keyed([a.plan, b.plan]);
  return x.size === y.size && [...x].every(([key, row]) => same(row, y.get(key)))
    && a.dismissed.length === b.dismissed.length && same([...a.dismissed].sort(), [...b.dismissed].sort());
}

/** The part of a stored plan that an account can hold. The rest stays on the device only and is counted. */
export function accountPart({ plan, dismissed }) {
  const part = {};
  let left = 0;
  for (const { date, item } of rowsOf(plan)) {
    const clean = isPlanDay(date) ? cleanPlanRow(item) : null;
    if (clean) (part[date] ||= []).push(clean); else left += 1;
  }
  return { plan: part, dismissed: dismissed.slice(-MAX_DISMISSED), left };
}

/** Put a merged plan back among the stored rows. A row that did not change keeps its exact stored form and place. */
export function withAccountPart(stored, merged) {
  const part = accountPart(stored);
  const [mine, next] = keyed([part.plan, merged.plan]);
  const keys = [...mine.keys()];
  const plan = {};
  const put = (date, item) => (plan[date] ||= []).push(item);
  let position = 0;
  for (const { date, item } of rowsOf(stored.plan)) {
    if (!isPlanDay(date) || !cleanPlanRow(item)) { put(date, item); continue; }
    const key = keys[position++], row = next.get(key);
    if (!row) continue;
    put(row.date, same(row, mine.get(key)) ? item : row.item);
    next.delete(key);
  }
  for (const { date, item } of next.values()) put(date, item);
  const kept = new Set(merged.dismissed), older = stored.dismissed.slice(0, -MAX_DISMISSED);
  return { plan, dismissed: [...new Set([...older, ...kept])] };
}

export const accountDocument = ({ plan, dismissed }, now) => buildPlannerTransfer(plan, dismissed.slice(-MAX_DISMISSED), now);
