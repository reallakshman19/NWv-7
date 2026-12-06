/**
 * breakingNewsService.js — shared breaking-news predicate + merge logic.
 *
 * `isBreakingStory` is the single source of truth for "is this breaking?" used
 * across ranking (front-page pin, top-stories pin) so server-flagged snapshot
 * items and client-detected items are treated identically.
 *
 * `mergeBreakingNews` combines the workflow-computed breaking snapshot with any
 * client-detected breaking items. Snapshot items win on conflicts (they reflect
 * the clean multi-source view), duplicates are collapsed, and the result is
 * ranked by breaking score.
 */

// Matches the legacy NewsContext threshold so behavior is consistent.
const BREAKING_SCORE_FLOOR = 1.5;
export const BREAKING_ITEM_MAX_AGE_MS = 6 * 60 * 60 * 1000;
export function breakingTimestamp(value) {
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) return n < 10_000_000_000 ? n * 1000 : n;
  return typeof value === 'string' && !/^\s*\d*\s*$/.test(value) ? Date.parse(value) || 0 : 0;
}
export function isFreshBreakingItem(item, now = Date.now()) {
  const provenance = String(item?.publishedAtSource || item?.timestampSource || '').toLowerCase();
  if (String(item?.timestampConfidence || '').toLowerCase() === 'low' || ['missing','invalid','fetch_time_fallback','unknown'].includes(provenance)) return false;
  const ts = breakingTimestamp(item?.publishedAt || item?.firstSeen);
  return ts > 0 && ts <= now && now - ts <= BREAKING_ITEM_MAX_AGE_MS;
}

export function isBreakingStory(item) {
  if (!item) return false;
  return Boolean(item.isBreaking) || Number(item.breakingScore || 0) > BREAKING_SCORE_FLOOR;
}

function dedupeKeys(item) {
  const keys = [];
  const id = String(item?.id || '').trim().toLowerCase();
  const url = String(item?.url || item?.link || '').trim();
  const title = String(item?.title || item?.headline || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (id) keys.push('id:' + id);
  if (url) {
    try {
      const u = new URL(url);
      u.hash = '';
      for (const key of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
      keys.push('url:' + u.href);
    } catch { keys.push('url:' + url); }
  }
  if (title) keys.push('title:' + title);
  return keys;
}

/**
 * @param {Array} clientBreaking   Items the in-session detector flagged.
 * @param {Array} snapshotBreaking Items from breaking_latest.json (authoritative).
 * @param {number} [limit]         Max items to return.
 */
export function mergeBreakingNews(clientBreaking = [], snapshotBreaking = [], limit = 3, now = Date.now()) {
  const seen = new Set();
  const selected = [];

  // Snapshot first so it wins on key collisions.
  for (const item of [...snapshotBreaking, ...clientBreaking]) {
    if (!item || !isBreakingStory(item) || !isFreshBreakingItem(item, now)) continue;
    const keys = dedupeKeys(item);
    if (keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key));
    selected.push(item);
  }

  return selected
    .sort((a, b) => (Number(b.breakingScore || 0) - Number(a.breakingScore || 0)) ||
                    (breakingTimestamp(b.publishedAt || b.firstSeen) - breakingTimestamp(a.publishedAt || a.firstSeen)))
    .slice(0, Math.max(0, limit));
}
