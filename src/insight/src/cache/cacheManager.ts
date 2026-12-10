import {INSIGHT_RETENTION_HOURS,isInsightReportCurrent,pruneInsightRevisions,withinInsightWindow} from '../../../services/insightRetention.js';
// ─────────────────────────────────────────────
//  INSIGHT TAB — Cache Manager
// ─────────────────────────────────────────────

import {
  SnapshotSlot,
  SnapshotCacheEntry,
  InsightStory,
  InsightParent,
  InsightConfig,
  SNAPSHOT_SLOTS,
} from "../types";

// ── In-process store (swap for Redis/DB in production) ───────────────────────

export type InsightSlotStore = Map<SnapshotSlot, SnapshotCacheEntry>;
const store: InsightSlotStore = new Map();

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Returns the cache entry for a slot if it is still valid within
 * the tolerance window, applying a stale penalty to story freshness
 * scores if the entry is over the ideal age but within tolerance.
 */
export function getCachedSlot(
  slot: SnapshotSlot,
  cfg: InsightConfig,
  ownedStore: InsightSlotStore = store,
  now = Date.now()
): SnapshotCacheEntry | null {
  if (slot === "now") return null; // "now" is never cached

  const original = ownedStore.get(slot);
  if (!original) return null;
  const stories=original.stories.filter(row=>isInsightReportCurrent(row,now,cfg.MAX_STORY_AGE_HOURS)).map(row=>pruneInsightRevisions(row,now));
  if(!stories.length){ownedStore.delete(slot);return null;}
  const entry={...original,stories};ownedStore.set(slot,entry);

  const ageMs   = now - entry.fetchedAt;
  const ttl     = cfg.CACHE_TTL[slot];
  const tol     = cfg.CACHE_TOLERANCE[slot];

  // Expired beyond TTL + tolerance → stale, reject
  if (ageMs > ttl + tol) return null;

  // Within tolerance but past TTL → apply stale penalty to stories
  if (ageMs > ttl) {
    const hoursOver = (ageMs - ttl) / (60 * 60 * 1000);
    const penalty   = hoursOver * cfg.STALE_PENALTY_PER_HOUR;
    return {
      ...entry,
      stories: entry.stories.map(s => ({
        ...s,
        freshnessScore: Math.max(0, s.freshnessScore - penalty),
      })),
    };
  }

  return entry;
}

/**
 * Write a fetched set of stories (and optionally full parent results)
 * back into the cache for a given slot.
 */
export function setCachedSlot(
  slot: SnapshotSlot,
  stories: InsightStory[],
  cfg: InsightConfig,
  parents?: InsightParent[],
  ownedStore: InsightSlotStore = store,
  now = Date.now()
): void {
  ownedStore.set(slot, {
    slot,
    fetchedAt: now,
    stories: stories.filter(row=>isInsightReportCurrent(row,now,cfg.MAX_STORY_AGE_HOURS)).map(row=>pruneInsightRevisions(row,now)),
    parents,
    ttlMs: cfg.CACHE_TTL[slot],
  });
}

/**
 * Invalidate a specific slot (force re-fetch on next run).
 */
export function invalidateSlot(slot: SnapshotSlot): void {
  store.delete(slot);
}

/**
 * Returns which slots need a fresh fetch:
 *  - "now" always
 *  - others only if cache is absent or expired
 */
export function slotsNeedingFetch(cfg: InsightConfig): SnapshotSlot[] {
  return SNAPSHOT_SLOTS.filter(slot => slot === "now" || getCachedSlot(slot, cfg) === null);
}

/**
 * Determines if a slot's cache is within the pre-warm window
 * (i.e., not yet expired but approaching TTL expiry).
 * Used to trigger background refresh before the user sees a stale load.
 */
export function needsPrewarm(slot: SnapshotSlot, cfg: InsightConfig): boolean {
  if (slot === "now") return false;
  const entry = store.get(slot);
  if (!entry) return false;
  const ageMs = Date.now() - entry.fetchedAt;
  const prewarmAt = cfg.CACHE_TTL[slot] - cfg.PREWARM_BEFORE_TTL_MS;
  return ageMs >= prewarmAt && ageMs < cfg.CACHE_TTL[slot];
}

/**
 * Assembles all available stories across slots — using cache where valid,
 * accepting fresh-fetched stories for expired slots.
 * Stories are tagged with their capturedAtSnapshot.
 */
export function getPublicationSlot(publishedAt: number, now: number = Date.now()): SnapshotSlot | null {
  const age = (now - publishedAt) / 3_600_000;
  if (!withinInsightWindow(publishedAt,now,INSIGHT_RETENTION_HOURS)) return null;
  return age < 4 ? "now" : age < 12 ? "minus4h" : age < 24 ? "minus12h" : age < 36 ? "minus24h" : "minus36h";
}

export function mergeSlotStories(
  freshBySlot: Partial<Record<SnapshotSlot, InsightStory[]>>,
  cfg: InsightConfig,
  ownedStore: InsightSlotStore = store,
  now = Date.now()
): InsightStory[] {
  const all: InsightStory[] = [];
  const tag = (stories: InsightStory[], requested: SnapshotSlot): InsightStory[] => stories.flatMap(story => {
    const actual = getPublicationSlot(story.publishedAt, now);
    if (!actual || !isInsightReportCurrent(story,now,cfg.MAX_STORY_AGE_HOURS)) return [];
    return [{ ...pruneInsightRevisions(story,now), requestedSnapshotSlot: requested, capturedAtSnapshot: actual }];
  });

  for (const slot of SNAPSHOT_SLOTS) {
    if (freshBySlot[slot]) {
      // Fresh fetch result — tag and store
      const tagged = tag(freshBySlot[slot]!, slot);
      if (slot !== "now") setCachedSlot(slot, tagged, cfg, undefined, ownedStore, now);
      all.push(...tagged);
    } else {
      // Use cache
      const cached = getCachedSlot(slot, cfg, ownedStore, now);
      if (cached) all.push(...tag(cached.stories, slot));
    }
  }

  return all;
}

/**
 * Returns a diagnostic snapshot of cache health across all slots.
 */
export function cacheStatus(cfg: InsightConfig, ownedStore: InsightSlotStore = store, now = Date.now()): Record<SnapshotSlot, {
  hit: boolean;
  ageMinutes: number | null;
  stale: boolean;
}> {
  const result = {} as ReturnType<typeof cacheStatus>;

  for (const slot of SNAPSHOT_SLOTS) {
    const entry = ownedStore.get(slot);
    if (!entry) {
      result[slot] = { hit: false, ageMinutes: null, stale: false };
    } else {
      const ageMs   = now - entry.fetchedAt;
      const stale   = ageMs > cfg.CACHE_TTL[slot];
      result[slot]  = {
        hit: true,
        ageMinutes: Math.round(ageMs / 60000),
        stale,
      };
    }
  }

  return result;
}
