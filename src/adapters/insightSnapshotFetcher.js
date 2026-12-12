import {INSIGHT_RETENTION_MS,isInsightReportCurrent,isInsightSnapshotReportCurrent,pruneInsightRevisions} from '../services/insightRetention.js';
import {sharedPublicationUrl,newestPublication} from '../utils/sharedPublication.js';
import {decodeInsightRegistry} from '../services/insightRegistryWire.js';
import historyPolicy from '../../config/insight_history.json';
import {readPublishedSnapshot} from '../utils/publishedSnapshotFetch.js';
/**
 * insightSnapshotFetcher.js
 *
 * Loads the pre-fetched Insight snapshot from public/newsdata/insight_latest.json
 * and produces a SlotFetcher-compatible function that filters stories by current age
 * (Date.now() - publishedAt) rather than the Python fetch slot — so a story
 * fetched at 6 am naturally becomes a "minus4h" story at 10 am without any
 * re-fetch.
 *
 * Golden rules enforced here:
 *  - slotMeta is NEVER used for display; only stories[] is consumed.
 *  - minus24h upper bound: 24 h ≤ age < 36 h  (not unlimited).
 *  - Stale snapshot is used as-is (no live fallback on static host).
 */

import { getSnapshotStorySlot, getSnapshotPoolHealth, createSlotProjectionCache } from './insightSnapshotIntake.js';
import {
  enrichRawStoryWithSnapshotSignals,
  getInsightSnapshotRuntimeSummary,
  isSupportedInsightSnapshotSchema,
} from './insightSnapshotSignalAdapter.js';
import INSIGHT_POLICY from '../../config/insight_policy.json';

const H = 3_600_000;
// INS-3 fix: freshness driven by policy file, not hardcoded constant
const FRESH_MAX_AGE_MS = (INSIGHT_POLICY.freshMaxAgeHours || 8) * H;
const STALE_MAX_AGE_MS = Math.min(INSIGHT_POLICY.staleMaxAgeHours*H,INSIGHT_RETENTION_MS);
// A loaded candidate is reused only within the same acquisition. Re-evaluate
// its age when a slower authority fallback finishes, rather than refetching.
export function isFreshInsightCandidate(snapshot,now=Date.now()){
  if(!snapshot?.stories?.length||!Number.isFinite(snapshot.freshnessMs)||!Number.isFinite(snapshot.artifactAgeMs))return false;
  const elapsed=Math.max(0,now-(snapshot.validatedAt??now));
  return snapshot.freshnessMs+elapsed<=FRESH_MAX_AGE_MS&&snapshot.artifactAgeMs+elapsed<=STALE_MAX_AGE_MS;
}
export function isUsableInsightCandidate(snapshot,now=Date.now()){
  if(!snapshot?.stories?.length||!Number.isFinite(snapshot.fetchedAt)||snapshot.fetchedAt<=0||snapshot.fetchedAt>now+300000)return false;
  const elapsed=Math.max(0,now-(snapshot.validatedAt??now));
  return Number.isFinite(snapshot.freshnessMs)&&snapshot.freshnessMs+elapsed<=STALE_MAX_AGE_MS&&now-snapshot.fetchedAt<=STALE_MAX_AGE_MS;
}

const SNAPSHOT_URL = (() => {
  const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
  return `${base}/newsdata/insight_latest.json`;
})();

/**
 * Fetch and validate the snapshot file.
 * @param {object} [options]
 * @param {boolean} [options.allowStale=false]  If false, returns null when file age > 3h.
 * @returns {Promise<object|null>}
 */
export async function loadInsightSnapshot({ allowStale = false } = {}) {
  const shared=sharedPublicationUrl('newsdata/insight_latest.json');
  if(!shared)return loadInsightPublication(SNAPSHOT_URL,allowStale);
  return (await newestPublication([shared,SNAPSHOT_URL],url=>loadInsightPublication(url,allowStale),value=>value.fetchedAt))?.value??null;
}
async function loadInsightPublication(url,allowStale){
  // Network deadlines permit existing fallback paths to proceed; no change
  // to editorial eligibility or ranking rules.
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
  try {
    const res = await fetch(url, { cache: 'no-cache',signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer' });
    if (!res.ok) return null;
    const snapshot = await readPublishedSnapshot(res,historyPolicy.maxPublicationBytes);
    if (!isSupportedInsightSnapshotSchema(snapshot)) return null;
    if (!Array.isArray(snapshot?.stories)) return null;
    // Transport age is not editorial age. Reject malformed/future artifacts and
    // calculate editorial freshness from usable publication evidence only.
    const nowMs = Date.now();
    const fetchedAt = Number(snapshot.fetchedAt);
    if (!Number.isFinite(fetchedAt) || fetchedAt <= 0 || fetchedAt > nowMs + 5 * 60_000) return null;
    const fileAge = Math.max(0, nowMs - fetchedAt);
    const health = getSnapshotPoolHealth(snapshot, nowMs);
    const eligible = Object.values(health.bySlot).flat().filter(row=>isInsightReportCurrent(row,nowMs));
    const newestStoryTs = eligible.reduce((latest, row) => Math.max(latest, row.publishedAt), 0);
    if (!newestStoryTs) return null;
    const storyAge = nowMs - newestStoryTs;
    const staleLimit = STALE_MAX_AGE_MS;
    if (fileAge > staleLimit || storyAge > staleLimit) return null;
    if (!allowStale && storyAge > FRESH_MAX_AGE_MS) return null;
    snapshot.freshnessMs = storyAge;
    snapshot.artifactAgeMs = fileAge;
    snapshot.heartbeatStale = fileAge > (INSIGHT_POLICY.heartbeatMaxAgeHours || 3) * H;
    const pool = (snapshot?.stories ?? []).filter(row=>isInsightSnapshotReportCurrent(row,nowMs)).map((story, index) => (
      enrichRawStoryWithSnapshotSignals({
        ...pruneInsightRevisions(story,nowMs,true),
        id: story?.id || story?.url || `snapshot-story-${index}`,
      }, snapshot)
    ));
    snapshot.stories = pool;
    if(snapshot.storyRegistry){const decoded=decodeInsightRegistry(snapshot.storyRegistry);if(!decoded)console.warn('[Insight] optional story registry unavailable');snapshot.storyRegistry=decoded;}

    return {
      ...snapshot,
      validatedAt:nowMs,
      runtimeSummary: getInsightSnapshotRuntimeSummary(snapshot),
    };
  } catch {
    return null;
  }finally{clearTimeout(timeout);}
}

/**
 * Build a SlotFetcher from a snapshot.
 * The fetcher filters the flat stories[] pool by current story age at call time,
 * so the same snapshot remains useful for many hours.
 *
 * @param {object} snapshot  A valid schemaVersion-2 snapshot object.
 * @returns {(slot: string) => Promise<object[]>}
 */
export function createSnapshotRawFetcher(snapshot) {
  const project=createSlotProjectionCache(referenceMs=>{
    const {pool,health}=buildInsightSnapshotPool(snapshot,referenceMs);
    const slots={};
    for(const row of pool){
      const key=getSnapshotStorySlot(row,referenceMs);
      (slots[key] ||= []).push(row);
    }
    const intakeSummary={
      totalStories:health.totalStories,sourceGroupCount:health.sourceGroupCount,
      categoryCount:health.categoryCount,directSlots:health.slots,
      selectedBySlot:Object.fromEntries(Object.keys(health.slots).map(key=>[key,slots[key]?.length||0])),
      maxTotalStories:MAX_INSIGHT_SNAPSHOT_STORIES,crossSlotFallback:false,
    };
    return {slots,intakeSummary};
  },()=>snapshot?.stories);
  return async (slot, {referenceMs=Date.now()}={}) => {
    const {slots,intakeSummary}=project(referenceMs);
    const selected=slots[slot]||[];
    return selected.map(story => ({
      ...story,
      _snapshotIntake: { requestedSlot: slot, selectedFromSlot: slot, fallback: false },
      _snapshotIntakeSummary: intakeSummary,
      _snapshotObservedAt: referenceMs,
    }));
  };
}

// Match the bounded publisher contract. A second 300-row cap discarded related
// reports before clustering: the same genuine 552-row capture fell from nine
// multi-angle parents to one. Quality thresholds and publication-age slots stay
// independent of this acquisition budget.
export const MAX_INSIGHT_SNAPSHOT_STORIES = 1000;

export function buildInsightSnapshotPool(snapshot, nowMs = Date.now()) {
  // The publisher already limits output to 1,000 stories / 3 MB. Keep all usable
  // reports within that bound rather than trimming away event corroboration.
  const health = getSnapshotPoolHealth({ ...snapshot,
    stories: Array.isArray(snapshot?.stories) ? snapshot.stories.slice(0, MAX_INSIGHT_SNAPSHOT_STORIES) : [] }, nowMs);
  const slots = ['now', 'minus4h', 'minus12h', 'minus24h', 'minus36h', 'minus48h'];
  const buckets = slots.map(slot => {
    const bySource = new Map();
    for (const story of (health.bySlot[slot] || [])
      .sort((a, b) => b.publishedAt - a.publishedAt || String(a.id).localeCompare(String(b.id)))) {
      const group = story.sourceGroup || 'unknown_source';
      if (!bySource.has(group)) bySource.set(group, []);
      bySource.get(group).push(story);
    }
    // Several large business feeds must not crowd out smaller independent
    // publishers before the event pipeline can inspect their evidence.
    const sources = [...bySource.values()], balanced = [];
    for (let index = 0; sources.some(rows => rows[index]); index++) {
      for (const rows of sources) if (rows[index]) balanced.push(rows[index]);
    }
    return balanced;
  });
  const pool = [], seen = new Set();
  for (let index = 0; pool.length < MAX_INSIGHT_SNAPSHOT_STORIES; index++) {
    let available = false;
    for (const bucket of buckets) {
      const story = bucket[index];
      if (!story) continue;
      available = true;
      const key = String(story.url || story.id);
      if (seen.has(key) || pool.length >= MAX_INSIGHT_SNAPSHOT_STORIES) continue;
      seen.add(key);
      pool.push(story);
    }
    if (!available) break;
  }
  return { pool, health };
}
