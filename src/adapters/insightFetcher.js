import { applyIncrementalUpdate, DEFAULT_CONFIG, normalizeStory } from '../insight/src/index.ts';
import {runInsightPipeline} from './insightObservedPipeline.js';
import { fetchStoriesForSlot as fetchRawStoriesForSlot } from './newsFetcher.js';
import { getEmbeddings } from './embeddingsAdapter.js';
import { extractEntities, extractVerbs, extractNumbers, extractKeywords } from './nlpAdapter.js';
import { loadInsightSnapshot, createSnapshotRawFetcher, isFreshInsightCandidate, isUsableInsightCandidate } from './insightSnapshotFetcher.js';
import { isValidSnapshotStory } from './insightSnapshotIntake.js';
import INSIGHT_POLICY from '../../config/insight_policy.json';
import { getInsightSnapshotSignals } from './insightSnapshotSignalAdapter.js';
import { getRuntimeCapabilities } from '../runtime/runtimeCapabilities.js';
import { isLiveMode } from '../utils/fetchMode.js';
import {
  createSectionsAuthorityInsightRawFetcher,
  loadSectionsAuthorityInsightFallback,
} from './insightSectionsAuthorityFallback.js';

export async function normalizeRawStories(rawStories, slot, cfg = DEFAULT_CONFIG, referenceTime = undefined) {
  if (!Array.isArray(rawStories) || rawStories.length === 0) return [];

  const observedAt = referenceTime ?? Date.now();
  const validRawStories = rawStories
    .map((story) => ({
      ...story,
      publishedAt: Number(story?.publishedAt || 0),
      sourceGroup: story?.sourceGroup || story?.source || 'unknown',
      summary: story?.summary || story?.description || '',
      url: story?.url || story?.link || '',
    }))
    .filter((story) => story.title && story.url && isValidSnapshotStory(story) && story.publishedAt <= observedAt && observedAt - story.publishedAt <= (INSIGHT_POLICY.staleMaxAgeHours || 48) * 3_600_000);

  if (validRawStories.length === 0) return [];

  const texts = validRawStories.map((story) => `${story.title || ''} ${story.summary || ''}`.trim());

  // Defensive: a failed embedding batch must not blank the whole slot. Fall back to
  // an empty embedding array; normalizeStory tolerates a missing/short vector.
  let embeddings = [];
  try {
    embeddings = await getEmbeddings(texts);
  } catch (error) {
    console.warn('[InsightFetcher] getEmbeddings failed; continuing without embeddings:', error?.message || error);
    embeddings = [];
  }

  const enriched = await Promise.all(validRawStories.map(async (raw, index) => {
    // Defensive: one bad story (NLP throw, malformed fields) must not reject the
    // whole Promise.all batch — return null and let the filter below drop it.
    try {
      const text = texts[index];
      const collectorSignals = getInsightSnapshotSignals(raw);
      const [entities, keywords, verbs, numbers] = collectorSignals.hasCollectorSignals
        ? [
            collectorSignals.entities,
            collectorSignals.keywords,
            collectorSignals.verbs,
            collectorSignals.numbers,
          ]
        : await Promise.all([
            extractEntities(text),
            extractKeywords(text),
            extractVerbs(text),
            extractNumbers(text),
          ]);

      return normalizeStory(
        {
          ...raw,
          angleHints: collectorSignals.angleHints,
          storySignals: {
            ...(raw.storySignals || {}),
            topicTokens: collectorSignals.topicTokens,
            numbers,
            angleHints: collectorSignals.angleHints,
          },
        },
        slot,
        cfg,
        embeddings[index] || [],
        entities,
        keywords,
        verbs,
        numbers,
        observedAt,
      );
    } catch (error) {
      console.warn(`[InsightFetcher] Skipping story during normalization (${raw?.id || raw?.url || 'unknown'}):`, error?.message || error);
      return null;
    }
  }));

  return enriched.filter(Boolean);
}

export async function slotFetcher(slot) {
  const rawStories = await fetchRawStoriesForSlot(slot);
  return normalizeRawStories(rawStories, slot, DEFAULT_CONFIG);
}

function createNormalizedSnapshotFetcher(snapshot, cfg = DEFAULT_CONFIG) {
  const rawFetcher = createSnapshotRawFetcher(snapshot);
  return async (slot) => {
    const rows = await rawFetcher(slot);
    return normalizeRawStories(rows, slot, cfg, rows[0]?._snapshotObservedAt ?? Date.now());
  };
}

function createNormalizedSectionsAuthorityFetcher(snapshot, cfg = DEFAULT_CONFIG) {
  const rawFetcher = createSectionsAuthorityInsightRawFetcher(snapshot);
  return async (slot) => {
    const rows = await rawFetcher(slot);
    return normalizeRawStories(rows, slot, cfg, rows[0]?._snapshotObservedAt ?? Date.now());
  };
}

export { runInsightPipeline, applyIncrementalUpdate, DEFAULT_CONFIG };

// Reject a "stale" snapshot older than this — beyond the 36h story-retention window a
// snapshot has no usable stories, so serving it as a "front page" is misleading.
const MAX_STALE_SNAPSHOT_AGE_MS = 48 * 60 * 60 * 1000;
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
 *   Then: stale Insight snapshot (≤ 48 h), best-effort browser live, empty state.
 *
 * On full-runtime (local / self-hosted):
 *   Live slotFetcher, blended with a best-effort snapshot fallback so sparse/failed
 *   live feeds never produce a blank front page.
 *
 * @returns {Promise<{ fetcher: Function, source: string, snapshotTs: number, contentHash: string }>}
 */
export async function createInsightFetcher() {
  const { preferSnapshots, browserWideFeedFetchAllowed } = getRuntimeCapabilities();
  const snapshotOnly = preferSnapshots || browserWideFeedFetchAllowed === false;
  const liveMode = isLiveMode();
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
      return {
        // The Sections epoch passed its acquisition freshness checks. Article
        // age determines Insight's slots, including the normal 24–36h slot.
        fetcher: createNormalizedSectionsAuthorityFetcher(snapshot),
        source: 'snapshot',
        requestedMode: liveMode ? 'live' : 'hybrid',
        snapshotTs: snapshot.fetchedAt,
        contentHash: snapshot.contentHash || '',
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
