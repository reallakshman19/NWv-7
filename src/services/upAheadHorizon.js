import policy from '../../config/upahead_retention_policy.json' with { type: 'json' };
import { addCalendarDays } from '../utils/dateKey.js';
import { upAheadDateKey, upAheadEventDayKey } from './upAheadLifecycle.js';

// The published file keeps its seven-day contract for installed apps. Which
// stored items a tab shows now, and which wait under Later, is decided here.
export function upAheadHorizon(item, now = Date.now()) {
  const day = upAheadDateKey(item);
  const window = policy.displayWindowDays[item?.category];
  if (!day || !window) return 'now';
  const today = upAheadEventDayKey(now, item);
  if (day <= addCalendarDays(today, window.now)) return 'now';
  return day <= addCalendarDays(today, window.later) ? 'later' : 'beyond';
}

export function splitByHorizon(items = [], now = Date.now()) {
  const split = { now: [], later: [], beyond: [] };
  for (const item of items) split[upAheadHorizon(item, now)].push(item);
  return split;
}

export function upAheadWindowDays(category) {
  return policy.displayWindowDays[category];
}
