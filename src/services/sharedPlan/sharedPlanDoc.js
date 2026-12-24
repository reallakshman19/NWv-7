import { isCalendarDateKey } from '../../utils/dateKey.js';

// A shared plan as data. Every field carries the time it was last changed, so
// two copies merge field by field, in any order, to the same result: one
// person's note and another's time both stay, a move leaves nothing behind,
// and a removal reaches everyone.
const FORMAT = 'newsnweather-shared-plan';
const VERSION = 1;
export const MAX_SHARED_ITEMS = 500;
const DAY = 86_400_000;
export const KEEP_REMOVED = 30 * DAY;
// How long a removal is remembered. A phone away for longer takes the shared copy as it is.
export const FORGET_REMOVED = 400 * DAY;

const text = max => value => typeof value === 'string' && value.length <= max;
const webLink = value => { try { return ['https:', 'http:'].includes(new URL(value).protocol); } catch { return false; } };
const flag = value => typeof value === 'boolean';
const FIELDS = {
  title: value => text(200)(value) && value.trim() !== '',
  date: value => value === '' || isCalendarDateKey(value),
  time: value => value === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(value),
  place: text(200),
  note: text(2000),
  link: value => value === '' || (text(2000)(value) && webLink(value)),
  by: text(40),
  done: flag,
  removed: flag,
};
export const SHARED_TEXT_LIMITS = { title: 200, place: 200, note: 2000, link: 2000 };
export const validSharedChanges = changes => Object.entries(changes).every(([key, value]) => FIELDS[key]?.(value));
const isId = value => /^[0-9a-f]{16}$/.test(value);
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');

export const newSharedPlan = (name, now = Date.now()) => ({ format: FORMAT, version: VERSION, id: randomId(), name: [name, now], items: {} });

const latest = fields => Math.max(0, ...Object.values(fields).map(entry => entry[1]));
// Later than anything already seen, so one phone's wrong clock cannot block the others.
const stamp = (seen, now) => Math.max(now, seen + 1);
const newer = (a, b) => (!a ? b : !b ? a : a[1] !== b[1] ? (a[1] > b[1] ? a : b) : JSON.stringify(a) >= JSON.stringify(b) ? a : b);
const mergeKeys = (a, b, pick) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].sort().map(key => [key, pick(a[key], b[key])]));

export function mergeSharedPlans(a, b) {
  return { ...a, name: newer(a.name, b.name), items: mergeKeys(a.items, b.items, (x = {}, y = {}) => mergeKeys(x, y, newer)) };
}

/** Only the given fields change. Returns the same plan when nothing differs. */
export function changeSharedItem(plan, id, changes, now = Date.now()) {
  const fields = plan.items[id] || {};
  const at = stamp(latest(fields), now);
  const next = Object.entries(changes).filter(([key, value]) => FIELDS[key]?.(value) && fields[key]?.[0] !== value);
  if (!next.length) return plan;
  return { ...plan, items: { ...plan.items, [id]: { ...fields, ...Object.fromEntries(next.map(([key, value]) => [key, [value, at]])) } } };
}
export const addSharedItem = (plan, values, now) => { const id = randomId(); return { id, plan: changeSharedItem(plan, id, values, now) }; };
export const renameSharedPlan = (plan, name, now = Date.now()) => (name === plan.name[0] ? plan : { ...plan, name: [name, stamp(plan.name[1], now)] });

const isRemoved = fields => fields.removed?.[0] === true;
const isShown = fields => Boolean(fields.title) && !isRemoved(fields);
export const countSharedItems = plan => Object.values(plan.items).filter(isShown).length;

/** Removed items can be put back for 30 days. After that only the fact of the removal is kept. */
export function tidySharedPlan(plan, now = Date.now()) {
  const items = Object.entries(plan.items).flatMap(([id, fields]) => {
    if (!isRemoved(fields)) return [[id, fields]];
    const age = now - fields.removed[1];
    return age > FORGET_REMOVED ? [] : [[id, age > KEEP_REMOVED ? { removed: fields.removed } : fields]];
  });
  return { ...plan, items: Object.fromEntries(items) };
}

/** A plan read back is untrusted: anyone with the code could have written it. */
export function readSharedPlan(value) {
  if (value?.format !== FORMAT || !Number.isInteger(value.version)) return { error: 'damaged' };
  if (value.version > VERSION) return { error: 'newer' };
  const valid = (entry, check) => Array.isArray(entry) && Number.isSafeInteger(entry[1]) && entry[1] >= 0 && entry[1] < 8.64e15 && check(entry[0]);
  if (!isId(value.id) || !valid(value.name, text(60)) || !value.items || typeof value.items !== 'object') return { error: 'damaged' };
  const items = Object.entries(value.items).filter(([id, fields]) => isId(id) && fields && typeof fields === 'object').slice(0, 5000)
    .map(([id, fields]) => [id, Object.fromEntries(Object.keys(FIELDS).filter(key => valid(fields[key], FIELDS[key])).map(key => [key, [fields[key][0], fields[key][1]]]))])
    .filter(([, fields]) => Object.keys(fields).length);
  return { plan: { format: FORMAT, version: VERSION, id: value.id, name: [value.name[0], value.name[1]], items: Object.fromEntries(items) } };
}

const toItem = ([id, fields]) => {
  const get = (key, fallback = '') => fields[key]?.[0] ?? fallback;
  const dateKey = get('date') || 'undated';
  return {
    id, dateKey, storageDateKey: dateKey, plannerSelectionKey: id, title: get('title'), time: get('time'), place: get('place'), note: get('note'),
    link: get('link'), done: get('done', false), by: get('by'), category: get('by') && `added by ${get('by')}`, removedAt: fields.removed?.[1],
    // The form and the calendar export read the same names as for a personal item.
    raw: { id, savedPlanId: id, type: 'manual', title: get('title'), planDate: dateKey === 'undated' ? null : dateKey, plannerDayChosen: dateKey !== 'undated',
      plannerTime: get('time'), plannerPlace: get('place'), note: get('note'), link: get('link') },
  };
};

/** The shared items by day, in the shape the Planner week uses. */
export function sharedPlanGroups(plan) {
  const byDay = new Map();
  for (const item of Object.entries(plan.items).filter(([, fields]) => isShown(fields)).map(toItem)) {
    byDay.set(item.dateKey, [...(byDay.get(item.dateKey) || []), item]);
  }
  const order = item => `${item.time || '99:99'} ${item.title.toLowerCase()} ${item.id}`;
  return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([dateKey, items]) => ({ dateKey, items: items.sort((a, b) => order(a).localeCompare(order(b))) }));
}

export const removedSharedItems = (plan, now = Date.now()) => Object.entries(plan.items)
  .filter(([, fields]) => isRemoved(fields) && fields.title && now - fields.removed[1] <= KEEP_REMOVED).map(toItem).sort((a, b) => b.removedAt - a.removedAt);
