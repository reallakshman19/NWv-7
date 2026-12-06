import { newsUrl, newsIdentityConflict } from './newsStoryIdentity.js';
import { BREAKING_POLICY, publicationTime, freshPublication, sameBreakingEvent } from './breakingNewsIntelligence.js';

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
export const BREAKING_ITEM_MAX_AGE_MS = BREAKING_POLICY.maxAgeMs;
export const breakingTimestamp=publicationTime;
export const isFreshBreakingItem=(item,now=Date.now())=>freshPublication(item,now);

export function nextBreakingExpiry(items = []) {
  const expiries = items.map(item => breakingTimestamp(item?.publishedAt)).filter(stamp => stamp > 0).map(stamp => stamp + BREAKING_ITEM_MAX_AGE_MS + 1);
  return expiries.length ? Math.min(...expiries) : null;
}

export function isBreakingStory(item) {
  if (!item) return false;
  if (item.isBreaking === false) return false;
  return Boolean(item.isBreaking) || Number(item.breakingScore || 0) > BREAKING_SCORE_FLOOR;
}

function dedupeKeys(item) {
  const keys = [];
  const id = String(item?.id || '').trim().toLowerCase();
  const title = String(item?.title || item?.headline || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (id) keys.push('id:' + id);
  const canonical = newsUrl(item);
  if (canonical) keys.push('url:' + canonical);
  if (title) keys.push('title:' + title);
  return keys;
}

/**
 * @param {Array} clientBreaking   Items the in-session detector flagged.
 * @param {Array} snapshotBreaking Items from breaking_latest.json (authoritative).
 * @param {number} [limit]         Max items to return.
 */
export function mergeBreakingNews(clientBreaking = [], snapshotBreaking = [], limit = 3, now = Date.now()) {
  const selected = [];
  const selectedKeys = [];

  // Snapshot first so it wins on key collisions.
  for (const item of [...snapshotBreaking, ...clientBreaking]) {
    if (!item || !isBreakingStory(item) || !isFreshBreakingItem(item, now)) continue;
    const keys = dedupeKeys(item);
    if (selected.some((prior, index) => !newsIdentityConflict(prior, item) && (keys.some(key => selectedKeys[index].includes(key)) || sameBreakingEvent(prior,item)))) continue;
    selectedKeys.push(keys);
    selected.push(item);
  }

  return selected
    .sort((a, b) => (Number(b.breakingScore || 0) - Number(a.breakingScore || 0)) ||
                    (breakingTimestamp(b.publishedAt || b.firstSeen) - breakingTimestamp(a.publishedAt || a.firstSeen)))
    .slice(0, Math.max(0, limit));
}
