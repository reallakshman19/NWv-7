import { isEcbFixingDay } from '../macro/fxFreshness.js';
import { selectFxReferences } from '../macro/selectFxReference.js';
import { calculateEventStatus, VERIFICATION_STATUSES } from '../events/ipoData.js';

export function selectTodayFx(rates = {}, now = Date.now()) {
  return selectFxReferences(rates, ['USD', 'EUR', 'GBP', 'OMR'], now);
}

export function selectTodayEvents(events = [], now = Date.now()) {
  return events.filter(event => event.verification === VERIFICATION_STATUSES.CONFIRMED_SCHEDULE &&
    event.authority && event.sourceUrl?.startsWith('https://') &&
    ['UPCOMING', 'IN_PROGRESS'].includes(calculateEventStatus(event, now).temporalState))
    .sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 3);
}

/** Exact dated observations only. No fill-forward, interpolation or invented baseline. */
export function todayHistoryPoints(series = [], now = Date.now()) {
  const lastDay = new Date(now).toISOString().slice(0, 10);
  const unique = new Map();
  for (const point of series || []) {
    if (!point || !isEcbFixingDay(point.date) || point.date > lastDay ||
        !Number.isFinite(point.rate) || point.rate <= 0) continue;
    if (unique.has(point.date) && unique.get(point.date) !== point.rate) unique.set(point.date, null);
    else if (!unique.has(point.date)) unique.set(point.date, point.rate);
  }
  return [...unique].filter(([, rate]) => rate !== null).sort(([left], [right]) => left.localeCompare(right))
    .slice(-30).map(([date, rate]) => ({ date, rate }));
}
