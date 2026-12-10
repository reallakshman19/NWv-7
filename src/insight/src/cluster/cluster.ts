// ─────────────────────────────────────────────
//  INSIGHT TAB — Event Clustering
// ─────────────────────────────────────────────

import {
  InsightConfig,
  InsightParent,
  InsightStory,
  SNAPSHOT_SLOTS,
  SnapshotSlot,
} from "../types";
import {
  eventSimilarity,
  createClusterComparisonContext,
  type ClusterComparisonContext,
  classifyAngle,
  cosineSimilarity,
} from "../dedup/dedup";
import { getTopicCohesionDiagnostics } from "./topicCohesion";
import { countPublisherEvidenceFamilies } from "../pipeline/publisherIdentity";
import { hasConflictingEventIdentity } from "./eventOccurrenceIdentity";
import { accumulateEventEmbedding, normalizeEventEmbedding } from "../pipeline/eventIntelligence";
import { compareOccurrence, OccurrenceCandidateIndex } from "./occurrenceAssociation";

// ── Cluster (internal working struct) ────────────────────────────────────────

interface Cluster {
  id: string;
  stories: InsightStory[];
  // FIX M-1: maintain a running mean embedding so comparisons use the centroid,
  // not just the first/highest-authority seed story
  centroidEmbedding: number[];
  embeddingSum?: number[];
  relatedReports?: Array<{leftId:string;rightId:string;reason:string}>;
}

/** Update centroid in-place when a new story is added to the cluster. */
function updateCentroid(cluster: Cluster, newStory: InsightStory): void {
  const sum = cluster.embeddingSum ?? cluster.stories.reduce<number[]>((total, story) =>
    accumulateEventEmbedding(total, story.embedding), []);
  cluster.embeddingSum = accumulateEventEmbedding(sum, newStory.embedding);
  cluster.centroidEmbedding = normalizeEventEmbedding(cluster.embeddingSum);
}

/** Cache a stable centroid wrapper until cluster membership/embedding changes. */
const centroidMemo = new WeakMap<Cluster,{count:number;embedding:number[];story:InsightStory}>();
function centroidStory(cluster: Cluster): InsightStory {
  const cached=centroidMemo.get(cluster);
  if(cached && cached.count===cluster.stories.length && cached.embedding===cluster.centroidEmbedding)return cached.story;
  const story={...getClusterRepresentative(cluster),embedding:cluster.centroidEmbedding};
  centroidMemo.set(cluster,{count:cluster.stories.length,embedding:cluster.centroidEmbedding,story});
  return story;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function computeClusterSeedScore(story: InsightStory): number {
  return (
    0.35 * clamp01(story.sourceAuthority) +
    0.25 * clamp01(story.rawProminence) +
    0.20 * clamp01(story.freshnessScore) +
    0.10 * clamp01(story.factualDensity) +
    0.10 * clamp01(story.summaryQuality)
  );
}

export function computeParentRepresentativeScore(story: InsightStory): number {
  return (
    0.30 * clamp01(story.sourceAuthority) +
    0.25 * clamp01(story.rawProminence) +
    0.20 * clamp01(story.summaryQuality) +
    0.15 * clamp01(story.factualDensity) +
    0.10 * clamp01(story.freshnessScore)
  );
}

// ── Main clustering function ──────────────────────────────────────────────────

/**
 * Groups stories into event clusters using a greedy single-pass approach.
 * Each new story is tested against existing cluster centroids.
 * Stories are sorted by sourceAuthority desc before clustering so the
 * most authoritative story seeds each cluster.
 */
export function clusterIntoParentEvents(stories: InsightStory[],cfg: InsightConfig,exhaustive=false): Cluster[] {
  const steps=clusterIntoParentEventSteps(stories,cfg,exhaustive);let step;
  do{step=steps.next();}while(!step.done);return step.value;
}
export function* clusterIntoParentEventSteps(
  stories: InsightStory[],
  cfg: InsightConfig,
  exhaustive=false
): Generator<void,Cluster[],void> {
  const clusters: Cluster[] = [];
  let comparisons=0;
  const context=createClusterComparisonContext();
  const index=new OccurrenceCandidateIndex();

  // Process highest-authority stories first — they become cluster seeds
  const sorted = [...stories].sort((a, b) => {
    const scoreDiff = computeClusterSeedScore(b) - computeClusterSeedScore(a);
    if (scoreDiff !== 0) return scoreDiff;

    const authorityDiff = b.sourceAuthority - a.sourceAuthority;
    if (authorityDiff !== 0) return authorityDiff;

    return b.publishedAt - a.publishedAt || a.id.localeCompare(b.id);
  });

  for (const story of sorted) {
    yield;
    let bestCluster: Cluster | null = null;
    let bestScore = -1;

    let bestIndex=-1;
    let related:{leftId:string;rightId:string;reason:string;score:number;clusterIndex:number}|null=null;
    for (const clusterIndex of index.candidates(story,clusters.length,cfg,exhaustive)) {
      if(++comparisons%16===0)yield;
      const cluster=clusters[clusterIndex];
      const rep=centroidStory(cluster);
      const relation=compareOccurrence(story,rep,cfg,context);
      if(relation.relation==="related"&&(!related||relation.score>related.score))
        related={leftId:story.id,rightId:rep.id,reason:relation.reason,score:relation.score,clusterIndex};
      if(relation.relation!=="same"&&relation.relation!=="possible")continue;
      if(relation.score<=bestScore)continue;
      // Conflict veto applies to every member, not just the centroid.
      if(cluster.stories.some(member=>hasConflictingEventIdentity(story,member,context.occurrences)))continue;
      if(relation.relation==="possible"&&!passesMultiStoryCheck(story,cluster,cfg,context))continue;
      bestScore=relation.score;
      bestCluster=cluster;bestIndex=clusterIndex;
      (story as any).clusterMatchDiagnostics={
        matchedClusterId:cluster.id,rawSimilarity:relation.raw,resolvedScore:relation.score,
        rule:relation.relation,reason:relation.reason,topicDiagnostics:getTopicCohesionDiagnostics(story,rep),
      };
    }

    if (bestCluster) {
      // FIX M-1: update centroid before pushing so subsequent comparisons reflect the new member
      updateCentroid(bestCluster, story);
      bestCluster.stories.push({ ...story, parentId: bestCluster.id });
      index.add(bestIndex,story);
      if(related&&related.clusterIndex!==bestIndex)(bestCluster.relatedReports??=[]).push({leftId:related.leftId,rightId:related.rightId,reason:related.reason});
    } else {
      const newCluster: Cluster = {
        id: `cluster_${story.id}`,
        stories: [{ ...story, parentId: `cluster_${story.id}` }],
        embeddingSum: [...story.embedding],
        centroidEmbedding: normalizeEventEmbedding(story.embedding),
      };
      if(related)newCluster.relatedReports=[{leftId:related.leftId,rightId:related.rightId,reason:related.reason}];
      index.add(clusters.length,story);
      clusters.push(newCluster);
    }
  }

  return clusters;
}

/**
 * For ambiguous cases (0.75–0.88), compare the candidate against
 * multiple stories in the cluster to reduce false positives.
 */
function passesMultiStoryCheck(
  story: InsightStory,
  cluster: Cluster,
  cfg: InsightConfig,context:ClusterComparisonContext
): boolean {
  const sample = cluster.stories.slice(0, 5); // avoid O(n²) on large clusters
  const scores = sample.map(s => eventSimilarity(story, s,context));
  const avg    = scores.reduce((a, b) => a + b, 0) / scores.length;
  return avg >= cfg.POSSIBLE_EVENT_THRESHOLD;
}

/**
 * Representative story for a cluster = highest parentRepresentativeScore.
 */
function getClusterRepresentative(cluster: Cluster): InsightStory {
  return cluster.stories.reduce((best, story) => {
    const storyScore = computeParentRepresentativeScore(story);
    const bestScore = computeParentRepresentativeScore(best);

    if (storyScore !== bestScore) {
      return storyScore > bestScore ? story : best;
    }

    if (story.sourceAuthority !== best.sourceAuthority) {
      return story.sourceAuthority > best.sourceAuthority ? story : best;
    }

    return story.publishedAt > best.publishedAt || (story.publishedAt===best.publishedAt&&story.id.localeCompare(best.id)<0) ? story : best;
  });
}

// ── Canonical parent creation ─────────────────────────────────────────────────

export function createCanonicalParent(
  cluster: Cluster,
  cfg: InsightConfig
): InsightParent {
  const stories = cluster.stories;
  const rep     = getClusterRepresentative(cluster);

  const representativeDiagnostics = {
    formulaVersion: "cluster-representative-v2-top-story-anchor",
    representativeId: rep.id,
    representativeScore: computeParentRepresentativeScore(rep),
    clusterSeedScore: computeClusterSeedScore(rep),
    rawProminence: rep.rawProminence,
    freshnessScore: rep.freshnessScore,
    sourceAuthority: rep.sourceAuthority,
  };

  // Tag all stories with their parentId and angle
  const tagged = stories.map(s => ({
    ...s,
    parentId: cluster.id,
    angle: classifyAngle(s),
  }));

  // Fix: the representative story gets base_report if no other angle matched
  const taggedRep = tagged.find(s => s.id === rep.id);
  if (taggedRep && taggedRep.angle === "base_report") {
    // Already correct
  }

  // Snapshot presence
  const snapshotPresence = SNAPSHOT_SLOTS.reduce((presence, slot) => {
    presence[slot] = tagged.some(s => s.capturedAtSnapshot === slot);
    return presence;
  }, {} as Record<SnapshotSlot, boolean>);

  // Aggregate entities
  const allOrgs    = [...new Set(tagged.flatMap(s => s.entities.orgs))];
  const allPlaces  = [...new Set(tagged.flatMap(s => s.entities.places))];
  const allVerbs   = [...new Set(tagged.flatMap(s => s.eventVerbs))];
  const allNumbers = [...new Set(tagged.flatMap(s => s.numbers))];

  const uniqueSources = countPublisherEvidenceFamilies(tagged.filter(s => s.sourceTier === "A" || s.sourceTier === "B"));
  const weightedDomainDiversity = tagged.reduce((sum, story) => {
    const domainWeight = cfg.DOMAIN_DIVERSITY_WEIGHT[story.sourceContentDomain || "unknown"] ?? 0.25;
    const wirePenalty = story.sourceDistributionType === "wire"
      ? cfg.WIRE_DOMAIN_DIVERSITY_PENALTY
      : 0;
    return sum + Math.max(0, domainWeight - wirePenalty);
  }, 0);

  const parent: InsightParent = {
    parentId:          cluster.id,
    canonicalHeadline: stripSourcePrefix(rep.title),
    canonicalSummary:  rep.summary,
    clusterStoryIds:   tagged.map(s => s.id),
    childStoryIds:     [],
    hiddenDuplicateIds:[],
    keyEntities:       allOrgs.slice(0, 5),
    keyPlaces:         allPlaces.slice(0, 5),
    keyVerbs:          allVerbs.slice(0, 5),
    keyNumbers:        allNumbers.slice(0, 5),
    firstSeenAt:       Math.min(...tagged.map(s => s.publishedAt)),
    latestSeenAt:      Math.max(...tagged.map(s => s.publishedAt)),
    snapshotPresence,
    impactScore:       0,
    persistenceScore:  computePersistenceScore(snapshotPresence),
    sourceDiversityScore: Math.min(1, (uniqueSources / 3) + (weightedDomainDiversity / Math.max(1, tagged.length * 6))),
    noveltyScore:      0,
    freshnessScore:    Math.max(...tagged.map(s => s.freshnessScore)),
    crossSnapshotMomentum: 0,
    editorialClarityScore: computeEditorialClarityScore(rep.title),
    regionBoost:       0,
    timelineCompletenessScore: 0,
    evolutionDiversityScore: 0,
    informationDeltaScore: 0,
    wirePenaltyScore: 0,
    finalParentScore:  0,
    isRising:          false,
    weakTree:          false,
    debug: {
      clusterSize:      tagged.length,
      hiddenCount:      0,
      matchedSnapshots: Object.entries(snapshotPresence)
                              .filter(([, v]) => v)
                              .map(([k]) => k as SnapshotSlot),
      scoreBreakdown:   {},
      replacements:     [],
      representativeDiagnostics,
    },
  };

  return parent;
}

// ── Score helpers ─────────────────────────────────────────────────────────────

export function computePersistenceScore(
  presence: Record<SnapshotSlot, boolean>
): number {
  return (
    0.32 * (presence.now      ? 1 : 0) +
    0.22 * (presence.minus4h  ? 1 : 0) +
    0.16 * (presence.minus12h ? 1 : 0) +
    0.12 * (presence.minus24h ? 1 : 0) +
    0.10 * (presence.minus36h ? 1 : 0) +
    0.08 * (presence.minus48h ? 1 : 0)
  );
}

function computeEditorialClarityScore(title: string): number {
  const CLICKBAIT = [/\bshocking\b/i, /you won'?t believe/i, /goes viral/i, /\bWOW\b/];
  if (CLICKBAIT.some(p => p.test(title))) return 0.1;

  const words = title.split(/\s+/).length;
  if (words < 4)  return 0.4;
  if (words > 20) return 0.5;
  return 1.0;
}

/**
 * Strip source-specific prefixes from titles.
 * e.g. "Reuters: Nvidia shares jump..." → "Nvidia shares jump..."
 */
function stripSourcePrefix(title: string): string {
  return title.replace(/^[A-Z][a-zA-Z\s]+:\s*/, "");
}
