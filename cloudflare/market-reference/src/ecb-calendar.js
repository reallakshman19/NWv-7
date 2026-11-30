import { getEcbFixingCalendar, isEcbFixingDay } from '../../../src/market/features/macro/fxFreshness.js';

export const DAY_MS = 24 * 60 * 60 * 1000;
export { isEcbFixingDay as isTargetOpen };

export function shiftDate(date, days) {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);
}

export function isCalendarDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date;
}

export function ecbWindow(now) {
  const { localDate: endDate, expectedDate } = getEcbFixingCalendar(now);
  return { startDate: shiftDate(endDate, -134), endDate, expectedDate };
}
