import { withMarketWorkspaceHash } from '../../../services/marketWorkspaceRoute.js';
import { canConvertFxRate, evaluateFxRateObservation, isEcbFixingDay } from '../macro/fxFreshness.js';
import { estimateOmrInr } from '../macro/fxMath.js';
import { calculateEventStatus, VERIFICATION_STATUSES } from '../events/ipoData.js';

export function withTodayPreview(hash, enabled) {
  const [path, query] = withMarketWorkspaceHash(hash, 'overview').split('?');
  const params = new URLSearchParams(query);
  if (enabled) params.set('preview', 'today');
  else params.delete('preview');
  return params.size ? path + '?' + params.toString() : path;
}

export function isTodayPreview(hash, view) {
  return view === 'overview' && hash.split('?')[0] === '#/markets' &&
    new URLSearchParams(hash.split('?')[1]).get('preview') === 'today';
}

export function selectTodayFx(rates = {}, now = Date.now()) {
  return ['USD', 'EUR', 'GBP', 'OMR'].map(base => {
    const id = base + '/INR';
    const item = rates[id];
    const direct = item?.value;
    const peg = base === 'OMR' ? estimateOmrInr(rates['USD/INR']?.value, now) : null;
    const usePeg = Boolean(peg && (!canConvertFxRate(direct, now) || direct.date < peg.date));
    const rate = usePeg ? peg : direct;
    const usable = canConvertFxRate(rate, now);
    const dated = usable && (evaluateFxRateObservation(rate, now).freshness === 'DATED_WARNING' || rate.recovered);
    return { id, base, rate: usable ? rate : null, date: evaluateFxRateObservation(rate, now) ? rate.date : null,
      status: usePeg ? 'Peg estimate' : usable ? (dated || item?.error ? 'Last available' : 'Daily reference')
        : item?.status === 'loading' ? 'Checking' : 'Unavailable',
      retained: Boolean(usable && (dated || item?.error)),
      error: Boolean(item?.error) };
  });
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
