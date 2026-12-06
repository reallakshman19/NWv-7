import { SECTION_SNAPSHOT_MAX_AGE_MS } from '../adapters/sectionsSnapshotFetcher.js';
import { AUTHORITY_FUTURE_SKEW_MS } from '../adapters/sectionsSnapshotAuthority.js';

// NewsContext's source type is transport, not a failover receipt. This is a
// presentation/provenance projection; never change acquisition or routing here.
export function getMainNewsStatus(envelope, nowMs = Date.now()) {
  const authority = envelope?.data?.authority;
  const summaries = Array.isArray(envelope?.data?.summaries) ? envelope.data.summaries : [];
  const source = envelope?.source || 'unknown';
  const fallbackUsed = Boolean(
    authority?.fallback === true ||
    envelope?.retainedLastKnownGood ||
    source === 'cache' || source === 'seed' ||
    summaries.some(row => ['stale-fallback', 'live-fallback'].includes(row?.fetchDiagnostics?.servedFrom))
  );
  let freshness = envelope?.freshness || 'unknown';
  if (envelope?.retainedLastKnownGood || authority?.stale) freshness = 'stale';
  if (freshness === 'fresh' && source === 'snapshot') {
    const timestamp = Number(authority?.fetchedAt ?? envelope?.producerTimestamp);
    if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > nowMs + AUTHORITY_FUTURE_SKEW_MS) {
      freshness = 'unknown';
    } else if (nowMs - timestamp > SECTION_SNAPSHOT_MAX_AGE_MS) {
      freshness = 'stale';
    }
  }
  return { source, fallbackUsed, freshness };
}
