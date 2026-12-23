import { upAheadDateKey, upAheadEventBounds, upAheadEventDayKey } from './upAheadLifecycle.js';

export const EVENT_ORDERS = { new: 'New events first', start: 'By start date' };

export function eventOrder(upAhead) {
  return Object.hasOwn(EVENT_ORDERS, upAhead?.eventOrder) ? upAhead.eventOrder : 'new';
}

const hasBegun = (item, now) => {
  const day = upAheadDateKey(item);
  return Boolean(day && day < upAheadEventDayKey(now, item));
};
const byTime = edge => (a, b) => (upAheadEventBounds(a)[edge] || Infinity) - (upAheadEventBounds(b)[edge] || Infinity) || 0;

/**
 * "new" puts events that begin today or later first, the soonest at the top,
 * and those that began on an earlier day after them, the first to end on top.
 * "start" sorts all by the day they begin. Nothing is left out in either.
 */
export function orderEvents(items = [], order = 'new', now = Date.now()) {
  const list = [...(items || [])].sort(byTime('start'));
  if (order !== 'new') return { items: list, runningFrom: -1 };
  const running = list.filter(item => hasBegun(item, now)).sort(byTime('end'));
  const fresh = list.filter(item => !hasBegun(item, now));
  return { items: [...fresh, ...running], runningFrom: running.length ? fresh.length : -1 };
}
