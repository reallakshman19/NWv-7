import { canonicalFundCode } from '../../contracts/instrumentIdentity.js';
import { isSourceClock } from '../../contracts/sourceReceipt.js';
import { fundNavDateWindow } from '../funds/fundMath.js';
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

/** Select only same-scheme, positive source observations within the reported window. */
export function todayFundHistoryPoints(history, code, now = Date.now()) {
  const canonical = canonicalFundCode(code);
  if (!canonical || canonicalFundCode(history?.schemeCode) !== canonical ||
    !Array.isArray(history?.observations) || history.observations.length > 30 ||
    !isSourceClock(history.windowStart,'day') || !isSourceClock(history.windowEnd,'day') ||
    history.windowStart > history.windowEnd || history.windowEnd > fundNavDateWindow(now).windowEnd ||
    Date.parse(history.windowEnd) - Date.parse(history.windowStart) > 13 * 86400000) return [];
  const dates = new Map();
  for (const row of history.observations) {
    if (!isSourceClock(row?.date,'day') || row.date < history.windowStart || row.date > history.windowEnd ||
      !Number.isFinite(row.nav) || row.nav <= 0) continue;
    if (dates.has(row.date) && dates.get(row.date) !== row.nav) dates.set(row.date, null);
    else if (!dates.has(row.date)) dates.set(row.date, row.nav);
  }
  return [...dates].filter(([, value]) => value !== null).sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}
