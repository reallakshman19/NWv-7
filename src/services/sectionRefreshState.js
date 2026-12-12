import { newsIdentityKey } from './newsStoryIdentity.js';

const array = value => Array.isArray(value) ? value : [];
const signature = rows => JSON.stringify(rows.map(row => [
  newsIdentityKey(row) || row?.id || row?.url, row?.publishedAt,
  row?.title, row?.description, row?.summary, row?.updatedAt,
]));

// Compare actual producer observations, not browser request completion times.
// Live or legacy rows without an observation clock retain their existing policy.
function publicationClock(rows){
  const stamps=rows.map(row=>Number(row?.sectionsPublicationAt)||0);
  return stamps.length&&stamps.every(at=>at>0)?Math.max(...stamps):0;
}
export function reconcileSectionRefresh(previous, incoming, {
  laneIds, observed, failureFor, isRetainable, previousStatus = {}, now = Date.now(),
}) {
  const news = {};
  const status = {};
  for (const lane of laneIds) {
    const old = array(previous[lane]);
    const next = array(incoming[lane]);
    const eligibleOld = old.filter(row => isRetainable(row, lane, now));
    const oldAt=publicationClock(eligibleOld),nextAt=publicationClock(next);
    const failure = failureFor(lane) || (oldAt&&nextAt&&nextAt<oldAt?'older_publication_ignored':null);
    const attempted = observed.has(lane);
    const oldGoodAt = previousStatus[lane]?.lastSuccessAt ?? null;
    if (!attempted) continue; // Removed/disabled lanes do not leak old results.
    if (!failure && next.length) {
      news[lane] = next;
      status[lane] = {
        state: signature(old) === signature(next) ? 'unchanged' : 'updated',
        checkedAt: now, lastSuccessAt: now,
      };
    } else {
      // A source's stale snapshot is usable, but is not a new successful check.
      // Never extend retention by replacing the original observation clock.
      news[lane] = eligibleOld.length ? eligibleOld :
        failure ? next.filter(row => isRetainable(row, lane, now)) : [];
      status[lane] = { state: news[lane].length ? 'retained' : 'unavailable',
        checkedAt: now, lastSuccessAt: oldGoodAt, reason: failure || 'no_eligible_stories' };
    }
  }
  return { news, status };
}

export const SECTION_RELOAD_CACHE_KEY = 'nw.sections.last-good.v1';
const MAX_CACHE_BYTES = 300_000;
const MAX_CACHE_AGE_MS = 30 * 60_000;

export function fingerprintPreference(value) {
  // Do not persist the actual preferences (custom feed URLs can contain tokens).
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

export function readSectionReloadCache(storage, preferenceKey, {
  laneIds, isRetainable, now = Date.now(),
}) {
  try {
    const raw = storage?.getItem(SECTION_RELOAD_CACHE_KEY);
    if (!raw || raw.length > MAX_CACHE_BYTES) return null;
    const cached = JSON.parse(raw);
    if (cached.preferenceKey !== fingerprintPreference(preferenceKey) || !Number.isFinite(cached.savedAt) ||
      cached.savedAt > now || now - cached.savedAt >= MAX_CACHE_AGE_MS) return null;
    const news = {};
    const status = {};
    for (const lane of laneIds) {
      const rows = array(cached.news?.[lane]).slice(0, 30)
        .filter(row => row && typeof row === 'object' && isRetainable(row, lane, now));
      if (!rows.length) continue;
      news[lane] = rows;
      status[lane] = {
        state: 'retained', checkedAt: null,
        lastSuccessAt: cached.status?.[lane]?.lastSuccessAt ?? null,
        reason: 'reloading_last_good',
      };
    }
    return Object.keys(news).length ? { news, status } : null;
  } catch { return null; }
}

export function writeSectionReloadCache(storage, preferenceKey, news, status, savedAt = Date.now()) {
  try {
    // Keep the leading rows from each lane and never store provider credentials.
    const rows = Object.fromEntries(Object.entries(news).map(([lane, items]) => [lane, array(items)
      .slice(0, 10).map(row => ({
        id: row.id, canonicalId: row.canonicalId, eventKey: row.eventKey, title: row.title,
        description: typeof row.description === 'string' ? row.description.slice(0, 300) : undefined,
        url: row.url, link: row.link, source: row.source, publishedAt: row.publishedAt,
        publishedAtSource: row.publishedAtSource, timestampSource: row.timestampSource,
        timestampConfidence: row.timestampConfidence, publishedAtConfidence: row.publishedAtConfidence,
        section: row.section, sourceSection: row.sourceSection, city: row.city,
        status: row.status, expiryAt: row.expiryAt, expiresAt: row.expiresAt,
        sectionsPublicationAt: row.sectionsPublicationAt, sectionsReadingOnly: row.sectionsReadingOnly,
      }))]));
    const serialized = JSON.stringify({ preferenceKey: fingerprintPreference(preferenceKey), savedAt, news: rows, status });
    if (serialized.length <= MAX_CACHE_BYTES) storage?.setItem(SECTION_RELOAD_CACHE_KEY, serialized);
  } catch { /* Storage is optional; acquisition still runs. */ }
}
