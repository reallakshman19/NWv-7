import { indexQuoteTime, indexValue } from '../../services/marketQuotePolicy.js';
import { qualifyTrackedEquities } from '../../services/marketEquityPolicy.js';
import { canonicalFundCode } from './instrumentIdentity.js';
import { isSourceClock } from './sourceReceipt.js';

const EQUITY_DELIVERY = new Set(['live', 'snapshot', 'cache', 'stale-snapshot', 'stale-cache']);
const DAY_MS = 86_400_000;
const QUOTE_LABELS = {
  'stale-cache': 'Stale cached quote',
  'stale-snapshot': 'Stale snapshot quote',
  cache: 'Cached quote',
  snapshot: 'Snapshot quote',
  live: 'Delayed quote',
};

function quoteStatus(row, sourceMode, wholeDaysOld) {
  const rowMode = row.sourceMode;
  // The delivered response cannot promote a row out of stale or cached status.
  const mode = ['stale-cache', 'stale-snapshot', 'cache', 'snapshot', 'live']
    .find(key => key === rowMode || key === sourceMode);
  if (mode?.startsWith('stale-')) return QUOTE_LABELS[mode];
  const label = QUOTE_LABELS[mode] ?? 'Dated quote';
  return wholeDaysOld >= 2 ? label + ` · ${wholeDaysOld} days old` : label;
}

/** Decorate an existing index-policy winner; never use the batch fetch time as its date. */
export function describeIndexObservation(row, sourceMode, now = Date.now()) {
  const at = indexQuoteTime(row, now);
  const value = indexValue(row);
  if (!at || value === null || [sourceMode, row?.sourceMode, row?.source, row?.sourceProvider]
    .some(mode => ['seed', 'free-open-only'].includes(String(mode ?? '').trim().toLowerCase()))) return null;
  return describeQuote(row, sourceMode, value, at, now);
}

function describeQuote(row, sourceMode, value, at, now) {
  const source = [row.sourceProvider, row.provider, row.source]
    .find(candidate => typeof candidate === 'string' && candidate.trim())?.trim() ?? null;
  return {
    value, source, observedAt: new Date(at).toISOString(),
    status: quoteStatus(row, sourceMode, Math.floor(Math.max(0, now - at) / DAY_MS)),
  };
}

/** Preserve the existing Today feed allowlist and exact tracked-share identity checks. */
export function selectTrackedQuoteDisplay(data, now = Date.now()) {
  const mode = data?.sourceMode;
  const rows = EQUITY_DELIVERY.has(mode) ? qualifyTrackedEquities(data.equities, now) : [];
  return new Map(rows.map(row => [
    row.symbol, describeQuote(row, mode, row.value, Date.parse(row.quoteAt), now),
  ]));
}

/** The fund store decides retrieval, retention and age eligibility. This describes its result. */
export function describeFundNav(code, nav, checkState) {
  const identity = canonicalFundCode(code);
  const valid = Boolean(identity && canonicalFundCode(nav?.schemeCode) === identity &&
    isSourceClock(nav?.date, 'day') && Number.isFinite(nav?.nav) && nav.nav > 0 &&
    ['provider', 'cache'].includes(nav.delivery));
  const retained = valid && (nav.delivery === 'cache' || checkState !== 'ready');
  const check = checkState === 'loading' ? 'Checking NAV…'
    : checkState === 'cooldown' ? 'NAV check rate limited'
    : checkState === 'error' ? 'NAV check failed' : null;
  return {
    value: valid ? nav.nav : null,
    date: valid ? nav.date : null,
    source: valid ? 'AMFI via MFapi' : null,
    checkedAt: valid ? nav.receipt?.checkedAt ?? nav.checkedAt ?? null : null,
    status: valid ? retained ? 'Last verified NAV' : 'Latest reported NAV' : 'NAV unavailable',
    check, retained,
  };
}
