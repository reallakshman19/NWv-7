import { hasConflictingEventIdentity, isGenericPublisherPage } from "../cluster/eventOccurrenceIdentity";
import { OccurrenceAssociator, createAssociationProfile } from "../cluster/occurrenceAssociation";
import { EpisodeReferenceContext } from "../cluster/episodeReference";
import { countPublisherEvidenceFamilies } from "./publisherIdentity";
// ─────────────────────────────────────────────
//  INSIGHT TAB — Main Pipeline Orchestrator
// ─────────────────────────────────────────────

import {
  InsightStory, InsightParent, InsightConfig,
  DEFAULT_CONFIG, PREWARM_SLOTS, SNAPSHOT_SLOTS, SnapshotSlot,
} from "../types";
import {
  getCachedSlot, setCachedSlot, mergeSlotStories,
  slotsNeedingFetch, needsPrewarm, cacheStatus,
} from "../cache/cacheManager";
import {
  applyPostClusterDeltaDedup,
  removeHardDuplicates,removeHardDuplicateSteps,createDuplicateDiagnostics,createClusterComparisonContext,
} from "../dedup/dedup";
import { clusterIntoParentEvents, clusterIntoParentEventSteps, createCanonicalParent } from "../cluster/cluster";
import { scoreAndRankParents } from "../ranking/ranking";
import { buildChildTree, isWeakTree, tryReplaceWeakestChild } from "../tree/treeBuilder";
import { enforceSourceDiverseChildSelection } from "../tree/sourceDiverseChildSelection";
import { applyTierCFallback } from "../pipeline/normalize";
import { extractInformationDelta } from "./deltaAtoms";
import { resolveReportLineage, compactCatalog, resolveRelatedOccurrences, resolveInternalThreadWitnesses, type CatalogParent, type RelatedOccurrence, type ReportLineage, type ReportSuppression } from "./eventIntelligence";
import {
  computeEventAnchor,
  computeTemporalTier,
  enrichClusterEvolution,
  inferEvolutionRole,
} from "./temporalTier";

const MIN_BALANCED_PARENT_COUNT = 3;
const MIN_BALANCED_AVG_ANGLE_COUNT = 1.4;
const MIN_BALANCED_AVG_TEMPORAL_TIER_COUNT = 1.8;
const MIN_BALANCED_AVG_EVOLUTION_ROLE_COUNT = 1.6;

// ── Types for external interfaces ─────────────────────────────────────────────

export interface InsightRunResult {
  parents:       InsightParent[];
  /** Full ranked discovery catalog; parents remains the featured legacy contract. */
  rankedParents?: CatalogParent[];
  relatedOccurrences?: RelatedOccurrence[];
  internalThreadWitnesses?: RelatedOccurrence[];
  reportLineage?: ReportLineage[];
  /** Associated source text excluded from ranking by Tier-C policy; not a duplicate. */
  excludedReports?: Array<{id:string;parentId:string;story:InsightStory;reason:string}>;
  storiesById:   Map<string, InsightStory>;
  hiddenIds:     Set<string>;
  /** Hard-ineligible evidence never participates in ranking, child selection or recovery. */
  excludedEvidence?: Map<string, { reason: string; parentId: string | null }>;
  eligibleStoryIds?: Set<string>;
  slotsRefetched: SnapshotSlot[];
  cacheStatus:   ReturnType<typeof cacheStatus>;
  ranAt:         number;
}

/** Provided by the host app: fetches raw stories for one snapshot slot */
export type SlotFetcher = (slot: SnapshotSlot) => Promise<InsightStory[]>;

/** Optional: previous cluster sizes for momentum computation */
export type PreviousClusterSizes = Map<string, number>;

// ── Main pipeline ─────────────────────────────────────────────────────────────

export async function runInsightPipeline(
  fetcher: SlotFetcher,
  cfg: InsightConfig = DEFAULT_CONFIG,
  previousClusterSizes: PreviousClusterSizes = new Map(),
  backgroundPrewarmCallback?: (slot: SnapshotSlot) => void,
  observe?: (event: { phase: string; [key: string]: any }) => void,
  snapshotRun?: { referenceMs: number; signal?: AbortSignal; yieldControl?: () => Promise<void>; exhaustiveClustering?: boolean; collectAssociationEvidence?: boolean; associationTracePairs?: Array<[string,string]> }
): Promise<InsightRunResult> {
  // Complete publication runs own their historical slots. Never import cached
  // stories from a different authority or mutate the live incremental cache.
  const ownedStore = snapshotRun ? new Map() : undefined;
  const checkpoint=async()=>{snapshotRun?.signal?.throwIfAborted();if(snapshotRun?.yieldControl)await snapshotRun.yieldControl();snapshotRun?.signal?.throwIfAborted();};
  async function runSteps<T>(steps:Generator<void,T,void>):Promise<T>{
    for(;;){const start=performance.now();let iterations=0;let step;
      do{step=steps.next();if(step.done)return step.value;iterations++;}while(iterations<128&&performance.now()-start<6);
      await checkpoint();
    }
  }
  const notify=(event: { phase: string; [key: string]: any })=>{try{observe?.(event);}catch{/* advisory */}};

  // ── Step 1: Resolve which slots need a fresh fetch ─────────────────────────
  const slotsToFetch = snapshotRun ? [...SNAPSHOT_SLOTS] : slotsNeedingFetch(cfg);
  const freshBySlot: Partial<Record<SnapshotSlot, InsightStory[]>> = {};

  await Promise.all(
    slotsToFetch.map(async slot => {
      try {
        freshBySlot[slot] = await fetcher(slot);
        notify({phase:'slot',slot,outcome:'success',count:freshBySlot[slot]?.length});
      } catch {
        notify({phase:'slot',slot,outcome:'failed'});
        freshBySlot[slot] = []; // degrade gracefully
      }
    })
  );

  if(snapshotRun?.signal||snapshotRun?.yieldControl)await checkpoint();
  // ── Step 2: Merge cached + fresh stories ───────────────────────────────────
  const referenceMs = snapshotRun?.referenceMs ?? Date.now();
  const allStories = mergeSlotStories(freshBySlot, cfg, ownedStore, referenceMs);

  // ── Step 3: Trigger background pre-warm if any slot is approaching TTL ─────
  if (backgroundPrewarmCallback && !snapshotRun) {
    for (const slot of PREWARM_SLOTS) {
      if (needsPrewarm(slot, cfg)) backgroundPrewarmCallback(slot);
    }
  }

  // ── Step 4: Hard duplicate removal ─────────────────────────────────────────
  notify({phase:'processing-start'});
  const processingStarted=performance.now();
  const hiddenIds = new Set<string>();
  const duplicateDiagnostics = createDuplicateDiagnostics();
  duplicateDiagnostics.lineage = new Map<string, ReportSuppression>();
  const deduped=snapshotRun?.yieldControl?await runSteps(removeHardDuplicateSteps(allStories,cfg,hiddenIds,duplicateDiagnostics)):removeHardDuplicates(allStories,cfg,hiddenIds,duplicateDiagnostics);
  const hardHidden = new Set(hiddenIds);
  const dedupMs=performance.now()-processingStarted;

  if(snapshotRun?.signal||snapshotRun?.yieldControl)await checkpoint();
  // ── Step 5: Event clustering ────────────────────────────────────────────────
  const excludedEvidence = new Map<string, { reason: string; parentId: string | null }>();
  const eventReports = deduped.filter(story => {
    if (!isGenericPublisherPage(story)) return true;
    excludedEvidence.set(story.id, { reason: "GENERIC_PUBLISHER_PAGE", parentId: null });
    return false;
  });
  const association=createAssociationProfile(eventReports.length);
  if(snapshotRun?.collectAssociationEvidence&&snapshotRun.associationTracePairs?.length){
    const resolve=(id:string)=>{const visited=new Set<string>();while(duplicateDiagnostics.lineage?.has(id)&&!visited.has(id)){visited.add(id);id=duplicateDiagnostics.lineage.get(id)!.keptId;}return id;};
    const targets=new Map<string,Set<string>>();
    for(const [left,right] of snapshotRun.associationTracePairs){
      const a=resolve(left),b=resolve(right);if(a===b)continue;
      for(const [from,to] of [[a,b],[b,a]]){if(!targets.has(from))targets.set(from,new Set());targets.get(from)!.add(to);}
    }
    association.traceTargets=targets;association.pairTrace=[];
  }
  const rawClusters=snapshotRun?.yieldControl?await runSteps(clusterIntoParentEventSteps(eventReports,cfg,snapshotRun?.exhaustiveClustering,association)):clusterIntoParentEvents(eventReports,cfg,snapshotRun?.exhaustiveClustering,association);
  const enrichmentStarted=performance.now();
  if(snapshotRun?.signal||snapshotRun?.yieldControl)await checkpoint();

  // ── Step 6: Enforce event-specific evidence eligibility BEFORE parent
  // construction. Cluster member copies carry the real parentId; the deduped
  // input list does not. Retain a reason ledger, never the excluded rows in a
  // visible parent or its story lookup map.
  const tagged = rawClusters.flatMap(cluster => cluster.stories);
  if(snapshotRun?.collectAssociationEvidence)notify({phase:'association-evidence',members:tagged.map(story=>({id:story.id,parentId:story.parentId,occurrenceAnchorId:story.occurrenceAnchorId})),aliases:[...(duplicateDiagnostics.lineage||[])].map(([id,edge])=>[id,edge.keptId]),threadLinks:rawClusters.flatMap(cluster=>(cluster.relatedReports||[]).filter(link=>link.relation==='thread')),pairTrace:association.pairTrace||[]});
  // Do not copy diagnostic source text into routine performance payloads.
  delete association.traceTargets;delete association.pairTrace;
  const admitted = applyTierCFallback(
    tagged.filter(story => !cfg.TIER_D_EXCLUDE || story.sourceTier !== "D"), cfg
  );
  const eligibleStoryIds = new Set(admitted.map(story => story.id));
  for (const story of tagged) {
    if (!eligibleStoryIds.has(story.id)) {
      excludedEvidence.set(story.id, {
        reason: story.sourceTier === "D" ? "TIER_D_EXCLUDED" : "TIER_C_FALLBACK_SUPPRESSED",
        parentId: story.parentId || null,
      });
    }
  }
  const clusters = rawClusters
    .map(cluster => ({ ...cluster, stories: cluster.stories.filter(story => eligibleStoryIds.has(story.id)) }))
    .filter(cluster => cluster.stories.length > 0);

  // ── Step 7: Parents and story lookup describe the SAME eligible population.
  const parents = clusters.map(cluster => createCanonicalParent(cluster, cfg));
  const storiesById = new Map<string, InsightStory>();
  for (const cluster of clusters) {
    for (const story of cluster.stories) storiesById.set(story.id, story);
  }
  for (const [index,parent] of parents.entries()) {
    enrichParentClusterForCE(parent, storiesById, cfg, snapshotRun?.referenceMs);
    if(snapshotRun?.yieldControl && index%4===3)await checkpoint();
  }
  if(snapshotRun?.signal||snapshotRun?.yieldControl)await checkpoint();

  // ── Step 8: Score and rank parents ─────────────────────────────────────────
  const enrichmentMs=performance.now()-enrichmentStarted;
  const rankStarted=performance.now();
  const ranked = scoreAndRankParents(parents, storiesById, cfg, previousClusterSizes);
  const rankMs=performance.now()-rankStarted;
  if(snapshotRun?.signal||snapshotRun?.yieldControl)await checkpoint();

  // ── Step 9: Select top N parents, handle weak tree demotion ────────────────
  const selectionStarted=performance.now();
  const topParents = selectTopParentsWithWeakTreeCheck(ranked, storiesById, cfg, hiddenIds, snapshotRun?.referenceMs);
  if(snapshotRun?.signal||snapshotRun?.yieldControl)await checkpoint();
  notify({phase:'selection',ranked,topParents,excludedEvidence,inputCount:allStories.length,dedupedCount:deduped.length,clusterCount:rawClusters.length,eligibleCount:eligibleStoryIds.size,hiddenCount:hiddenIds.size});
  notify({phase:'timing',dedupMs,association,enrichmentMs,rankMs,selectionMs:performance.now()-selectionStarted});

  // FIX M-5: do NOT pass topParents to setCachedSlot for "now" —
  // getCachedSlot("now") always returns null so the parents were never read back.
  // "now" stories are cached purely so mergeSlotStories can tag them correctly
  // on the next incremental call.
  setCachedSlot("now", freshBySlot["now"] ?? [], cfg, undefined, ownedStore, snapshotRun?.referenceMs);

  return {
    parents:        topParents,
    rankedParents: compactCatalog(ranked),
    relatedOccurrences: resolveRelatedOccurrences(rawClusters.flatMap(cluster=>cluster.relatedReports||[]),storiesById),
    internalThreadWitnesses: resolveInternalThreadWitnesses(rawClusters.flatMap(cluster=>cluster.relatedReports||[]),storiesById),
    reportLineage: resolveReportLineage(duplicateDiagnostics.lineage, storiesById, hardHidden),
    excludedReports: tagged.filter(row=>row.sourceTier==='C'&&!eligibleStoryIds.has(row.id)&&row.parentId&&clusters.some(cluster=>cluster.id===row.parentId)).map(story=>({id:story.id,parentId:story.parentId!,story,reason:'TIER_C_FALLBACK_SUPPRESSED'})),
    storiesById,
    hiddenIds,
    excludedEvidence,
    eligibleStoryIds,
    slotsRefetched: slotsToFetch,
    cacheStatus:    cacheStatus(cfg, ownedStore, snapshotRun?.referenceMs),
    ranAt:          snapshotRun?.referenceMs ?? Date.now(),
  };
}

function safeArray<T>(value: T[] | undefined | null): T[] {
  return Array.isArray(value) ? value : [];
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function getParentChildStories(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): InsightStory[] {
  return safeArray(parent.childStoryIds)
    .map(id => storiesById.get(id))
    .filter(Boolean) as InsightStory[];
}

function getVisibleAngleCount(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): number {
  const angles = new Set(
    getParentChildStories(parent, storiesById)
      .map(story => story.angle || "unknown")
      .filter(angle => angle !== "unknown")
  );

  return angles.size;
}

function getChildSourceGroupCount(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): number {
  return countPublisherEvidenceFamilies(getParentChildStories(parent, storiesById));
}

function getChildTemporalTierCount(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): number {
  const temporalTiers = new Set(
    getParentChildStories(parent, storiesById)
      .map(story => story.temporalTier)
      .filter(Boolean)
  );

  return temporalTiers.size;
}

function getChildEvolutionRoleCount(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): number {
  const evolutionRoles = new Set(
    getParentChildStories(parent, storiesById)
      .map(story => story.evolutionRole)
      .filter(Boolean)
  );

  return evolutionRoles.size;
}

function getClusterSnapshotCount(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): number {
  const snapshots = new Set(
    safeArray(parent.childStoryIds)
      .map(id => storiesById.get(id))
      .filter(Boolean)
      .map(story => story?.capturedAtSnapshot)
      .filter(Boolean)
  );

  return snapshots.size;
}

function getAngleRecoveryCount(parent: InsightParent): number {
  const diagnostics = (parent.debug as any)?.childSelectionDiagnostics;
  return Number(diagnostics?.angleRecovery?.recoveredCount || 0);
}

function enrichParentClusterForCE(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>,
  cfg: InsightConfig,
  referenceMs?: number
): InsightStory[] {
  const clusterStories = parent.clusterStoryIds
    .map(id => storiesById.get(id))
    .filter(Boolean) as InsightStory[];
  const sortedByTime = enrichClusterEvolution(parent, clusterStories, cfg, referenceMs)
    .sort((a,b) => a.publishedAt - b.publishedAt || b.sourceAuthority - a.sourceAuthority || String(a.id).localeCompare(String(b.id)));

  for (const [index, story] of sortedByTime.entries()) {
    // Simultaneous records are not temporal progression, but can repeat the
    // same content. Stable authority/ID order establishes the comparison only.
    const baseline = sortedByTime.slice(0, index).slice(-cfg.MAX_BASELINE_STORIES_FOR_DELTA);
    const delta = extractInformationDelta(story, baseline);
    story.informationDelta = delta;
    story.informationDeltaScore = delta.deltaScore;
    story.repeatedFactPenalty = delta.repeatedFactPenalty;
    storiesById.set(story.id, story);
  }

  return sortedByTime;
}

function getParentClusterStories(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): InsightStory[] {
  return parent.clusterStoryIds
    .map(id => storiesById.get(id))
    .filter(Boolean) as InsightStory[];
}

function hasCompleteCEFields(stories: InsightStory[]): boolean {
  return stories.every(story =>
    story.temporalTier !== undefined &&
    story.evolutionRole !== undefined &&
    story.informationDeltaScore !== undefined
  );
}

export function computePostTreeQualityScore(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>,
  cfg: InsightConfig
): number {
  const childCount = safeArray(parent.childStoryIds).length;
  const visibleAngleCount = getVisibleAngleCount(parent, storiesById);
  const childSourceGroupCount = getChildSourceGroupCount(parent, storiesById);
  const snapshotCount = getClusterSnapshotCount(parent, storiesById);
  const recoveryCount = getAngleRecoveryCount(parent);

  const baseScore = clamp01(Number(parent.finalParentScore || 0));
  const angleBonus = Math.min(0.30, visibleAngleCount * 0.09);
  const strongAngleBonus = visibleAngleCount >= 3 ? 0.10 : 0;
  const childDepthBonus = Math.min(0.12, (childCount / Math.max(1, cfg.WEAK_TREE_CHILD_MIN)) * 0.10);
  const sourceDiversityBonus = Math.min(0.10, (childSourceGroupCount / Math.max(1, cfg.MIN_SOURCES_PER_TREE)) * 0.08);
  const snapshotBonus = Math.min(0.08, snapshotCount * 0.02);
  const recoveryBonus = Math.min(0.06, recoveryCount * 0.02);

  const singleAnglePenalty = visibleAngleCount < 2 ? 0.22 : 0;
  const weakTreePenalty = parent.weakTree ? 0.18 : 0;
  const thinChildPenalty = childCount < cfg.WEAK_TREE_CHILD_MIN ? 0.10 : 0;

  const postTreeQualityScore =
    baseScore +
    angleBonus +
    strongAngleBonus +
    childDepthBonus +
    sourceDiversityBonus +
    snapshotBonus +
    recoveryBonus -
    singleAnglePenalty -
    weakTreePenalty -
    thinChildPenalty;

  const roundedScore = Math.round(postTreeQualityScore * 10000) / 10000;

  (parent.debug as any).postTreeQualityDiagnostics = {
    formulaVersion: "post-tree-quality-v1-angle-first-selection",
    baseScore,
    childCount,
    visibleAngleCount,
    childSourceGroupCount,
    snapshotCount,
    recoveryCount,
    angleBonus,
    strongAngleBonus,
    childDepthBonus,
    sourceDiversityBonus,
    snapshotBonus,
    recoveryBonus,
    singleAnglePenalty,
    weakTreePenalty,
    thinChildPenalty,
    postTreeQualityScore: roundedScore,
  };

  return roundedScore;
}

function getPostTreeCoverageScore(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>,
  cfg: InsightConfig
): number {
  const metrics = getPostTreeCoverageMetrics(parent, storiesById);
  const minChildCount = Math.min(2, cfg.MAX_CHILDREN_PER_PARENT);

  return (metrics.childCount >= minChildCount ? 4 : 0) +
    (metrics.angleCount >= 2 ? 4 : 0) +
    (metrics.temporalTierCount >= 2 ? 2 : 0) +
    (metrics.evolutionRoleCount >= 2 ? 2 : 0);
}

function getPostTreeCoverageMetrics(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): {
  childCount: number;
  angleCount: number;
  temporalTierCount: number;
  evolutionRoleCount: number;
} {
  return {
    childCount: safeArray(parent.childStoryIds).length,
    angleCount: getVisibleAngleCount(parent, storiesById),
    temporalTierCount: getChildTemporalTierCount(parent, storiesById),
    evolutionRoleCount: getChildEvolutionRoleCount(parent, storiesById),
  };
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function passesBalancedCoverageFrontier(
  parents: InsightParent[],
  storiesById: Map<string, InsightStory>
): boolean {
  if (parents.length < MIN_BALANCED_PARENT_COUNT) return false;

  const metrics = parents.map(parent => getPostTreeCoverageMetrics(parent, storiesById));

  return average(metrics.map(item => item.angleCount)) >= MIN_BALANCED_AVG_ANGLE_COUNT &&
    average(metrics.map(item => item.temporalTierCount)) >= MIN_BALANCED_AVG_TEMPORAL_TIER_COUNT &&
    average(metrics.map(item => item.evolutionRoleCount)) >= MIN_BALANCED_AVG_EVOLUTION_ROLE_COUNT;
}

function selectBalancedCoverageFrontier(
  orderedParents: InsightParent[],
  storiesById: Map<string, InsightStory>,
  cfg: InsightConfig
): InsightParent[] | null {
  // Sort by coverage score first so highest-coverage parents are picked first,
  // but always return exactly TOP_PARENTS to avoid reducing the visible parent count.
  const candidates = [...orderedParents].sort((a, b) => {
    const aCoverage = getPostTreeCoverageScore(a, storiesById, cfg);
    const bCoverage = getPostTreeCoverageScore(b, storiesById, cfg);
    if (bCoverage !== aCoverage) return bCoverage - aCoverage;
    return comparePostTreeParentQuality(a, b, storiesById, cfg);
  });

  // Take up to TOP_PARENTS; check once after filling.
  const selected = candidates.slice(0, cfg.TOP_PARENTS);
  return passesBalancedCoverageFrontier(selected, storiesById) ? selected : null;
}

export function comparePostTreeParentQuality(
  a: InsightParent,
  b: InsightParent,
  storiesById: Map<string, InsightStory>,
  cfg: InsightConfig
): number {
  const aChildCount = safeArray(a.childStoryIds).length;
  const bChildCount = safeArray(b.childStoryIds).length;
  const aOneChildWeak = Boolean(a.weakTree && aChildCount < 2);
  const bOneChildWeak = Boolean(b.weakTree && bChildCount < 2);

  if (aOneChildWeak !== bOneChildWeak) return aOneChildWeak ? 1 : -1;

  const aQuality = Number((a.debug as any)?.postTreeQualityDiagnostics?.postTreeQualityScore || 0);
  const bQuality = Number((b.debug as any)?.postTreeQualityDiagnostics?.postTreeQualityScore || 0);

  if (bQuality !== aQuality) return bQuality - aQuality;

  const aCoverage = getPostTreeCoverageScore(a, storiesById, cfg);
  const bCoverage = getPostTreeCoverageScore(b, storiesById, cfg);
  if (bCoverage !== aCoverage) return bCoverage - aCoverage;

  const aWeak = Boolean(a.weakTree);
  const bWeak = Boolean(b.weakTree);
  if (aWeak !== bWeak) return aWeak ? 1 : -1;

  if (b.finalParentScore !== a.finalParentScore) return b.finalParentScore - a.finalParentScore;

  return b.latestSeenAt - a.latestSeenAt;
}

/**
 * Builds and repairs a parent's visible child tree from CE-enriched stories.
 * Inputs are the parent, candidate cluster, shared story map, config, and
 * hidden-id set. The output is ordered children persisted to parent/storiesById;
 * fallback coverage repair is bounded by authority and delta gates.
 */
export function selectChildStoriesForParent(
  parent: InsightParent,
  clusterStories: InsightStory[],
  storiesById: Map<string, InsightStory>,
  cfg: InsightConfig,
  hiddenIds: Set<string>
): InsightStory[] {
  const children = buildChildTree(parent, clusterStories, cfg, hiddenIds);

  const sourceDiversityChildren = enforceSourceDiverseChildSelection(
    parent,
    children,
    clusterStories,
    cfg,
    hiddenIds
  );

  parent.childStoryIds = sourceDiversityChildren.map(child => child.id);

  for (const child of sourceDiversityChildren) {
    storiesById.set(child.id, child);
    hiddenIds.delete(child.id);
  }

  const clusterIdSet = new Set(parent.clusterStoryIds);
  parent.hiddenDuplicateIds = [...hiddenIds].filter(id => clusterIdSet.has(id));
  parent.debug.hiddenCount = parent.hiddenDuplicateIds.length;

  parent.weakTree = isWeakTree(sourceDiversityChildren, cfg);
  computePostTreeQualityScore(parent, storiesById, cfg);

  return sourceDiversityChildren;
}

// ── Top-parent selection with weak tree demotion ──────────────────────────────

export function selectTopParentsWithWeakTreeCheck(
  ranked: InsightParent[],
  storiesById: Map<string, InsightStory>,
  cfg: InsightConfig,
  hiddenIds: Set<string>,
  referenceMs?: number
): InsightParent[] {
  const evaluated: InsightParent[] = [];

  for (const parent of ranked) {
    const parentClusterStories = getParentClusterStories(parent, storiesById);
    const clusterStories = hasCompleteCEFields(parentClusterStories)
      ? parentClusterStories
      : enrichParentClusterForCE(parent, storiesById, cfg, referenceMs);
    const dedupedCluster = applyPostClusterDeltaDedup(clusterStories, hiddenIds, cfg);

    selectChildStoriesForParent(
      parent,
      dedupedCluster,
      storiesById,
      cfg,
      hiddenIds
    );

    evaluated.push(parent);
  }

  evaluated.sort((a, b) => comparePostTreeParentQuality(a, b, storiesById, cfg));

  const strongTrees = evaluated.filter(parent => !parent.weakTree);
  const weakTrees = evaluated.filter(parent => parent.weakTree);
  const orderedParents = [...strongTrees, ...weakTrees];
  const topParents = orderedParents.slice(0, cfg.TOP_PARENTS);

  if (passesBalancedCoverageFrontier(topParents, storiesById)) {
    return topParents;
  }

  const frontier = selectBalancedCoverageFrontier(orderedParents, storiesById, cfg);
  return frontier || topParents;
}

// ── Incremental update (new "now" stories arrive) ─────────────────────────────

/**
 * Called when a fresh batch of "now" stories arrives between full pipeline runs.
 * Only processes new stories (not already in storiesById).
 * Updates affected parent trees in-place without re-ranking all parents.
 */
export function applyIncrementalUpdate(
  newStories: InsightStory[],
  existingResult: InsightRunResult,
  cfg: InsightConfig
): InsightRunResult {
  const { parents, storiesById, hiddenIds } = existingResult;
  const excludedEvidence = existingResult.excludedEvidence instanceof Map
    ? new Map(existingResult.excludedEvidence)
    : new Map<string, { reason: string; parentId: string | null }>();
  const eligibleStoryIds = existingResult.eligibleStoryIds instanceof Set
    ? new Set(existingResult.eligibleStoryIds)
    : new Set(storiesById.keys());
  const trulyNew = newStories.filter(story =>
    !storiesById.has(story.id) && !excludedEvidence.has(story.id)
  );
  if (trulyNew.length === 0) return existingResult;

  const occurrenceContext=createClusterComparisonContext();
  const incrementalAssociator=new OccurrenceAssociator(new EpisodeReferenceContext([...storiesById.values(),...trulyNew]));
  for (const incoming of trulyNew) {
    if (isGenericPublisherPage(incoming)) {
      excludedEvidence.set(incoming.id, { reason: "GENERIC_PUBLISHER_PAGE", parentId: null });
      continue;
    }
    let matched = false;
    for (const parent of parents) {
      const rep = getClusterRepStory(parent, storiesById);
      if (!rep) continue;
      // A candidate must be compatible with the WHOLE event, not just one
      // authoritative representative. Prevent a bridge between occurrences.
      const previous = getParentClusterStories(parent, storiesById);
      if (previous.some(member => hasConflictingEventIdentity(member, incoming))) continue;
      const relation=incrementalAssociator.compare(incoming,rep,cfg,occurrenceContext);
      if(relation.relation!=="same"&&relation.relation!=="thread")continue;
      matched = true;
      const story:InsightStory = { ...incoming, parentId: parent.parentId,occurrenceAnchorId:incoming.id,
        threadReference:{anchorReportId:rep.id,relation:"thread",reason:"Incremental reference; direct occurrence not re-established",evidence:relation.evidence} };
      if (cfg.TIER_D_EXCLUDE && story.sourceTier === "D") {
        excludedEvidence.set(story.id, { reason: "TIER_D_EXCLUDED", parentId: parent.parentId });
        break;
      }

      // Existing and arriving evidence go through the SAME deterministic
      // hard-duplicate and Tier-C policy as the initial pipeline. A later
      // high-authority duplicate can replace its lower-authority predecessor.
      const duplicateHidden = new Set<string>();
      const deduped = removeHardDuplicates([...previous, story], cfg, duplicateHidden);
      const admitted = applyTierCFallback(
        deduped.map(member => ({ ...member, parentId: parent.parentId })), cfg
      );
      const admittedIds = new Set(admitted.map(member => member.id));
      for (const member of [...previous, story]) {
        if (admittedIds.has(member.id)) continue;
        const reason = duplicateHidden.has(member.id)
          ? "INCREMENTAL_HARD_DUPLICATE"
          : member.sourceTier === "D" ? "TIER_D_EXCLUDED" : "TIER_C_FALLBACK_SUPPRESSED";
        excludedEvidence.set(member.id, { reason, parentId: parent.parentId });
        eligibleStoryIds.delete(member.id);
        storiesById.delete(member.id);
        hiddenIds.add(member.id);
      }
      if (!admittedIds.has(story.id)) break;

      for (const member of admitted) {
        storiesById.set(member.id, member);
        eligibleStoryIds.add(member.id);
        excludedEvidence.delete(member.id);
      }
      // Rebuild canonical metadata and score from the new admitted population;
      // a replaced representative must not remain the headline/diagnostic ID.
      Object.assign(parent, createCanonicalParent({ id: parent.parentId, stories: admitted, centroidEmbedding: [] }, cfg));
      for (const member of admitted) hiddenIds.delete(member.id);
      // Rebuild using only admitted members. Never preserve an earlier child
      // that policy just removed, or add excluded rows during the recovery pass.
      enrichParentClusterForCE(parent, storiesById, cfg);
      const freshCluster = getParentClusterStories(parent, storiesById);
      scoreAndRankParents([parent], storiesById, cfg);
      const dedupedCluster = applyPostClusterDeltaDedup(freshCluster, hiddenIds, cfg);
      selectChildStoriesForParent(parent, dedupedCluster, storiesById, cfg, hiddenIds);
      parent.hiddenDuplicateIds = [...hiddenIds].filter(id => parent.clusterStoryIds.includes(id));
      break;
    }
    // Unmatched news is a candidate for the next complete run, not an
    // orphan record pretending to be an eligible visible parent member.
    if (!matched) continue;
  }

  for (const parent of parents) {
    const nowCount = parent.clusterStoryIds
      .filter(id => storiesById.get(id)?.capturedAtSnapshot === "now").length;
    parent.isRising = nowCount >= cfg.RISING_THRESHOLD;
  }
  return { ...existingResult, parents, storiesById, hiddenIds, excludedEvidence, eligibleStoryIds,
    rankedParents: undefined, reportLineage: undefined, relatedOccurrences: undefined, internalThreadWitnesses: undefined };
}

function getClusterRepStory(
  parent: InsightParent,
  storiesById: Map<string, InsightStory>
): InsightStory | null {
  let best: InsightStory | null = null;
  let bestAuth = -1;
  for (const id of parent.clusterStoryIds) {
    const s = storiesById.get(id);
    if (s && s.sourceAuthority > bestAuth) { best = s; bestAuth = s.sourceAuthority; }
  }
  return best;
}
