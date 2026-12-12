import {combineRetainedRawFetchers} from './insightRetainedHistory.js';
import {withRankedInsightEvidence} from './insightRankedEvidence.js';
import {INSIGHT_RETENTION_MS} from '../services/insightRetention.js';
import { applyIncrementalUpdate, DEFAULT_CONFIG } from '../insight/src/index.ts';
import {runInsightPipeline} from './insightObservedPipeline.js';
import { fetchStoriesForSlot as fetchRawStoriesForSlot } from './newsFetcher.js';
import { loadInsightSnapshot, createSnapshotRawFetcher, isFreshInsightCandidate, isUsableInsightCandidate } from './insightSnapshotFetcher.js';
import { getRuntimeCapabilities } from '../runtime/runtimeCapabilities.js';
import { getDatasetFetchMode, FETCH_MODES } from '../utils/fetchMode.js';
import {
  createSectionsAuthorityInsightRawFetcher,
  loadSectionsAuthorityInsightFallback,
} from './insightSectionsAuthorityFallback.js';

import {normalizeRawStories} from './insightNormalizeRows.js';

export async function slotFetcher(slot) {
  const rawStories = await fetchRawStoriesForSlot(slot);
  return normalizeRawStories(rawStories, slot, DEFAULT_CONFIG);
}

function createNormalizedSnapshotFetcher(snapshot, cfg = DEFAULT_CONFIG) {
  const rawFetcher = createSnapshotRawFetcher(snapshot);
  const fetcher=async (slot) => {
    const rows = await rawFetcher(slot);
    return normalizeRawStories(rows, slot, cfg, rows[0]?._snapshotObservedAt ?? Date.now());
  };
  fetcher.snapshotRawFetcher=rawFetcher;
  fetcher.publishedStoryRegistry=snapshot.storyRegistry;
  fetcher.publishedRankHistory=snapshot.publishedRankHistory;
  return fetcher;
}

function createNormalizedSectionsAuthorityFetcher(snapshot, cfg = DEFAULT_CONFIG, history = null) {
  const current = createSectionsAuthorityInsightRawFetcher(snapshot);
  const rawFetcher = history?combineRetainedRawFetchers(current,createSnapshotRawFetcher(history)):current;
  const fetcher=async (slot) => {
    const rows = await rawFetcher(slot);
    return normalizeRawStories(rows, slot, cfg, rows[0]?._snapshotObservedAt ?? Date.now());
  };
  fetcher.snapshotRawFetcher=rawFetcher;
  if(history?.storyRegistry)fetcher.publishedStoryRegistry=history.storyRegistry;
  fetcher.publishedRankHistory=history?.publishedRankHistory;
  return fetcher;
}

export { runInsightPipeline, applyIncrementalUpdate, DEFAULT_CONFIG, normalizeRawStories };

// Reject a "stale" snapshot older than this — beyond the 36h story-retention window a
// snapshot has no usable stories, so serving it as a "front page" is misleading.
const MAX_STALE_SNAPSHOT_AGE_MS = INSIGHT_RETENTION_MS;
// Minimum live stories per slot before we blend in snapshot stories (live can be sparse
// at night or when proxies fail; we never want a blank front page).
const MIN_LIVE_PER_SLOT = 5;

// Stale snapshots keep a real multi-angle floor (2 sources / 2 children) so "different
// angles from different sources" survives degraded data instead of silently collapsing
// to single-angle clusters.
const STALE_PIPELINE_OVERRIDES = {
  WEAK_TREE_CHILD_MIN: 2,
  MIN_SOURCES_PER_TREE: 2,
  TIER_D_EXCLUDE: false,
};

function dedupeStoriesById(stories) {
  const seen = new Set();
  const out = [];
  for (const story of stories || []) {
    const key = String(story?.id || story?.url || story?.title || '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(story);
  }
  return out;
}

/**
 * withSnapshotFallback — composite per-slot fetcher that runs `primary` first and, when
 * it returns fewer than `minPerSlot` usable stories, blends in `fallback`'s stories for
 * that slot (deduped). Guarantees the front page never goes blank when one source is thin.
 */
function withSnapshotFallback(primary, fallback, minPerSlot = MIN_LIVE_PER_SLOT) {
  if (typeof fallback !== 'function') return primary;
  return async (slot) => {
    let primaryStories = [];
    try {
      primaryStories = await primary(slot);
    } catch (error) {
      console.warn(`[InsightFetcher] primary fetch failed for slot ${slot}; using fallback:`, error?.message || error);
      primaryStories = [];
    }
    if (Array.isArray(primaryStories) && primaryStories.length >= minPerSlot) {
      return primaryStories;
    }
    let fallbackStories = [];
    try {
      fallbackStories = await fallback(slot);
    } catch (error) {
      console.warn(`[InsightFetcher] fallback fetch failed for slot ${slot}:`, error?.message || error);
      fallbackStories = [];
    }
    return dedupeStoriesById([...(primaryStories || []), ...(fallbackStories || [])]);
  };
}

/**
 * createInsightFetcher — returns the appropriate SlotFetcher depending on runtime.
 *
 * Hybrid tries fresh Insight and Sections snapshots before browser acquisition.
 *
 * On github.io (preferSnapshots = true):
 *   Live mode: fresh selected Sections authority first (Cloudflare/GitHub routing).
 *   Hybrid mode: fresh Insight snapshot, then the selected Sections authority.
 *   Then: stale Insight snapshot (≤ 36 h), best-effort browser live, empty state.
 *
 * On full-runtime (local / self-hosted):
 *   Live slotFetcher, blended with a best-effort snapshot fallback so sparse/failed
 *   live feeds never produce a blank front page.
 *
 * @returns {Promise<{ fetcher: Function, source: string, snapshotTs: number, contentHash: string }>}
 */
async function createInsightSourceFetcher({retainHistory=false}={}) {
  const { preferSnapshots, browserWideFeedFetchAllowed } = getRuntimeCapabilities();
  const snapshotOnly = preferSnapshots || browserWideFeedFetchAllowed === false;
  const liveMode = getDatasetFetchMode('insight') === FETCH_MODES.LIVE;
  // One validated artifact per acquisition, reused across fresh/stale/live
  // branches. Authority preference is unchanged; do not duplicate download,
  // JSON parse or enrichment when the fresh candidate is ineligible.
  let candidatePromise=null;
  const candidate=()=>candidatePromise||(candidatePromise=loadInsightSnapshot({allowStale:true}));
  const freshCandidate=async()=>{const value=await candidate();return isFreshInsightCandidate(value)?value:null;};
  let fresh = liveMode ? null : await freshCandidate();

  if (!fresh?.stories.length && (!liveMode || snapshotOnly)) {
    const authorityFallback = await loadSectionsAuthorityInsightFallback({ force: liveMode });

    if (authorityFallback) {
      const { snapshot, runtimeSummary } = authorityFallback;
      // Sections freshness does not invalidate still-retained historical
      // Insight articles. Reuse the already requested publication when possible.
      let history=null;
      if(retainHistory){try{const prior=await candidate();if(isUsableInsightCandidate(prior)&&Date.now()-Number(prior.fetchedAt)<=MAX_STALE_SNAPSHOT_AGE_MS)history=prior;}catch(error){console.warn('[Insight] retained history unavailable',error?.message||error);}}
      return {
        // The Sections epoch passed its acquisition freshness checks. Article
        // age determines Insight's slots, including the normal 24–36h slot.
        fetcher: createNormalizedSectionsAuthorityFetcher(snapshot,DEFAULT_CONFIG,history),
        source: 'snapshot',
        requestedMode: liveMode ? 'live' : 'hybrid',
        snapshotTs: snapshot.fetchedAt,
        contentHash: [snapshot.contentHash,history?.contentHash].filter(Boolean).join('|'),
        sectionsRuntimeSummary: runtimeSummary,
      };
    }

    if (liveMode) {
      console.warn('[InsightFetcher] Static Live mode could not load a fresh Sections authority snapshot; falling back to Insight snapshot/live acquisition.');
      fresh = await freshCandidate();
    }
  }

  if (fresh?.stories.length) {
    return {
      fetcher:     createNormalizedSnapshotFetcher(fresh, DEFAULT_CONFIG),
      source:      'snapshot',
      snapshotTs:  fresh.fetchedAt,
      contentHash: fresh.contentHash,
      snapshotRuntimeSummary: fresh.runtimeSummary,
    };
  }

  if (snapshotOnly) {
    const stale = await candidate();
    const staleAgeMs = stale ? Date.now() - Number(stale.fetchedAt || 0) : Infinity;
    if (isUsableInsightCandidate(stale) && staleAgeMs <= MAX_STALE_SNAPSHOT_AGE_MS) {
      console.warn('[InsightFetcher] Using stale snapshot — fresh snapshot unavailable');
      const staleConfig = { ...DEFAULT_CONFIG, ...STALE_PIPELINE_OVERRIDES };
      return {
        fetcher:     createNormalizedSnapshotFetcher(stale, staleConfig),
        source:      'stale-snapshot',
        snapshotTs:  stale.fetchedAt,
        contentHash: stale.contentHash,
        snapshotRuntimeSummary: stale.runtimeSummary,
        pipelineConfigOverrides: { ...STALE_PIPELINE_OVERRIDES },
      };
    }

    if (stale) {
      console.warn(`[InsightFetcher] Stale snapshot too old (${Math.round(staleAgeMs / 3_600_000)}h) — not serving it`);
    }

    // A static runtime may not fan out to browser RSS/proxies.
    if (browserWideFeedFetchAllowed === false) {
      return { fetcher: async () => [], source: 'unavailable', snapshotTs: null, contentHash: '' };
    }
    // Explicitly allowed wide-feed hosts retain the legacy last-resort live path.
    return {
      fetcher:     slotFetcher,
      source:      'live',
      snapshotTs:  Date.now(),
      contentHash: '',
    };
  }

  // Full-runtime: live slotFetcher, blended with a best-effort snapshot fallback.
  let snapshotFetcher = null;
  try {
    const snapshot = await candidate();
    const snapAgeMs = snapshot ? Date.now() - Number(snapshot.fetchedAt || 0) : Infinity;
    if (isUsableInsightCandidate(snapshot) && snapAgeMs <= MAX_STALE_SNAPSHOT_AGE_MS) {
      snapshotFetcher = createNormalizedSnapshotFetcher(snapshot, DEFAULT_CONFIG);
    }
  } catch (error) {
    console.warn('[InsightFetcher] snapshot fallback unavailable for live mode:', error?.message || error);
  }

  return {
    fetcher:     withSnapshotFallback(slotFetcher, snapshotFetcher, MIN_LIVE_PER_SLOT),
    source:      'live',
    snapshotTs:  Date.now(),
    contentHash: '',
  };
}

export async function createInsightFetcher({rankAuthority}={}){
  // Application callers explicitly share the existing Sections request. Pure
  // Insight source-adapter callers keep their existing acquisition contract.
  const [info,authority]=await Promise.all([createInsightSourceFetcher({retainHistory:Boolean(rankAuthority)}),rankAuthority]);
  const cfg={...DEFAULT_CONFIG,...info.pipelineConfigOverrides};
  const source=info.source==='unavailable'&&authority?.rows?.length?
    (authority.source==='live'?'live':authority.freshness==='stale'?'stale-snapshot':'snapshot'):info.source;
  return {...info,source,fetcher:withRankedInsightEvidence(info.fetcher,authority?{...authority,publishedRankHistory:info.fetcher.publishedRankHistory||[]}:authority,cfg)};
}

import { buildInsightBenchmarkArticles } from '../benchmarks/insightBenchmark.js';

// ── Benchmark slot fetcher (dev mode only) ────────────────────────────────
export const benchmarkSlotFetcher = async (slot) => {
  const all = buildInsightBenchmarkArticles();
  const NOW = Date.now();
  const H   = 3_600_000;
  return all.filter(a => {
    const age = NOW - a.publishedAt;
    switch (slot) {
      case 'now'      : return age < 4 * H;
      case 'minus4h'  : return age >= 4 * H  && age < 12 * H;
      case 'minus12h' : return age >= 12 * H && age < 24 * H;
      case 'minus24h' : return age >= 24 * H && age < 36 * H;
      default         : return true;
    }
  });
};
