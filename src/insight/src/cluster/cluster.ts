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
  createClusterComparisonContext,
  classifyAngle,
  cosineSimilarity,
} from "../dedup/dedup";
import { getTopicCohesionDiagnostics } from "./topicCohesion";
import { countPublisherEvidenceFamilies } from "../pipeline/publisherIdentity";
import { hasConflictingEventIdentity } from "./eventOccurrenceIdentity";
import { accumulateEventEmbedding, normalizeEventEmbedding } from "../pipeline/eventIntelligence";
import { OccurrenceAssociator, createAssociationProfile, type AssociationProfile, type OccurrenceComparison } from "./occurrenceAssociation";
import { EpisodeReferenceContext, EpisodeReferenceIndex } from "./episodeReference";

// ── Cluster (internal working struct) ────────────────────────────────────────

interface Cluster {
  id: string;
  stories: InsightStory[];
  // FIX M-1: maintain a running mean embedding so comparisons use the centroid,
  // not just the first/highest-authority seed story
  centroidEmbedding: number[];
  embeddingSum?: number[];
  relatedReports?: Array<{leftId:string;rightId:string;reason:string;relation?:"thread"|"related";evidence?:string[]}>;
}

/** Update centroid in-place when a new story is added to the cluster. */
function updateCentroid(cluster: Cluster, newStory: InsightStory): void {
  const sum = cluster.embeddingSum ?? cluster.stories.reduce<number[]>((total, story) =>
    accumulateEventEmbedding(total, story.embedding), []);
  cluster.embeddingSum = accumulateEventEmbedding(sum, newStory.embedding);
  cluster.centroidEmbedding = normalizeEventEmbedding(cluster.embeddingSum);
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
 * Each new story is tested against indexed actual report references.
 * Stories are sorted by sourceAuthority desc before clustering so the
 * most authoritative story seeds each cluster.
 */
export function clusterIntoParentEvents(stories: InsightStory[],cfg: InsightConfig,exhaustive=false,profile=createAssociationProfile(stories.length)): Cluster[] {
  const steps=clusterIntoParentEventSteps(stories,cfg,exhaustive,profile);let step;
  do{step=steps.next();}while(!step.done);return step.value;
}
export function* clusterIntoParentEventSteps(
  stories: InsightStory[],
  cfg: InsightConfig,
  exhaustive=false,
  profile=createAssociationProfile(stories.length)
): Generator<void,Cluster[],void> {
  const clusters: Cluster[] = [];
  // Assigned copies own occurrence membership; source index keeps original features.
  const assigned=new Map<string,InsightStory>();
  const originals=new Map(stories.map(row=>[row.id,row]));
  const occurrenceMembers=new Map<string,InsightStory[]>();
  let comparisons=0;
  const started=performance.now();
  const context=createClusterComparisonContext();
  const references=new EpisodeReferenceContext(stories);
  const index=new EpisodeReferenceIndex(references);
  const associator=new OccurrenceAssociator(references,profile);
  profile.preparationMs=performance.now()-started;

  // Process highest-authority stories first — they become cluster seeds
  const seedScores=new Map(stories.map(row=>[row.id,computeClusterSeedScore(row)]));
  const sorted = [...stories].sort((a, b) => {
    const scoreDiff = seedScores.get(b.id)! - seedScores.get(a.id)!;
    if (scoreDiff !== 0) return scoreDiff;

    const authorityDiff = b.sourceAuthority - a.sourceAuthority;
    if (authorityDiff !== 0) return authorityDiff;

    return b.publishedAt - a.publishedAt || a.id.localeCompare(b.id);
  });

  for (const story of sorted) {
    yield;
    type Match={index:number;member:InsightStory;relation:OccurrenceComparison};
    const bestByOccurrence=new Map<string,Match>();
    const threadLinks:Array<{leftId:string;rightId:string;reason:string;relation:"thread";evidence:string[]}>=[];
    const evaluated=new Map<string,OccurrenceComparison>();
    let related:Match|undefined;
    const compare=(member:InsightStory)=>{
      let value=evaluated.get(member.id);
      if(!value){value=associator.compare(story,originals.get(member.id)??member,cfg,context);evaluated.set(member.id,value);}
      return value;
    };
    const priority=(m:Match)=>m.relation.relation==="same"?2:1;
    const better=(x:Match,y:Match)=>priority(x)>priority(y)||
      (priority(x)===priority(y)&&(x.relation.score>y.relation.score||
       (x.relation.score===y.relation.score&&x.member.id.localeCompare(y.member.id)<0)));
    const candidates=index.candidates(story,exhaustive);
    const targets=profile.traceTargets?.get(story.id);
    const retrieved=targets?new Set(candidates.filter(row=>targets.has(row.story.id)).map(row=>row.story.id)):null;
    profile.candidatePairs+=candidates.length;
    for(const candidate of candidates){
      if(++comparisons%16===0)yield;
      const relation=compare(candidate.story);
      const match={index:candidate.cluster,member:candidate.story,relation};
      if(relation.relation==="related"&&(!related||relation.score>related.relation.score))related=match;
      // Preserve the pair-level thread witness even when complete-link parent admission rejects it.
      // The final resolver still excludes same-parent and ineligible endpoints.
      if(relation.scopedThread||(relation.relation==="thread"&&relation.evidence.length>0))threadLinks.push({leftId:story.id,rightId:candidate.story.id,reason:relation.reason,relation:"thread",evidence:relation.evidence});
      if(relation.relation!=="same"&&relation.relation!=="thread")continue;
      const member=assigned.get(candidate.story.id);
      const key=match.index+":"+(member?.occurrenceAnchorId||candidate.story.id);
      const prior=bestByOccurrence.get(key);
      if(!prior||better(match,prior))bestByOccurrence.set(key,match);
    }
    const matches=[...bestByOccurrence.values()].sort((x,y)=>priority(y)-priority(x)||y.relation.score-x.relation.score||x.index-y.index||x.member.id.localeCompare(y.member.id));
    let accepted:Match|undefined,fallback:Match|undefined;
    let acceptedSame=false;
    const parentConflicts=new Map<number,boolean>();
    for(const match of matches){
      const cluster=clusters[match.index];
      // Direct admission belongs to the proven occurrence group, not unrelated
      // sibling occurrences in a parent. Complete-link still checks every pair.
      const candidateAnchor=assigned.get(match.member.id)?.occurrenceAnchorId;
      const group=candidateAnchor?occurrenceMembers.get(candidateAnchor)||[]:[];
      if(match.relation.relation==="same"&&group.length&&group.every(member=>compare(member).relation==="same")){
        accepted=match;acceptedSame=true;break;
      }
      // Parent-only admission retains all-member conflict and direct seed checks.
      let conflict=parentConflicts.get(match.index);
      if(conflict===undefined){
        conflict=cluster.stories.some(member=>{
          profile.conflictChecks++;
          const original=originals.get(member.id)??member;
          return references.scope(references.get(story),references.get(original))!=="compatible"||
            hasConflictingEventIdentity(story,original,context.occurrences);
        });
        parentConflicts.set(match.index,conflict);
      }
      if(conflict)continue;
      const seedRelation=compare(cluster.stories[0]);
      if(!["same","thread"].includes(seedRelation.relation)){
        if(!related||match.relation.score>related.relation.score)related=match;
        continue;
      }
      fallback??=match;
    }
    accepted??=fallback;
    if(accepted){
      const cluster=clusters[accepted.index];
      const anchor=assigned.get(accepted.member.id)!;
      // Acceptance above already proved complete-link; fallback never has that proof.
      const sameOccurrence=acceptedSame;
      const occurrenceAnchorId=sameOccurrence?anchor.occurrenceAnchorId:story.id;
      const relation=sameOccurrence?"same":"thread";
      updateCentroid(cluster,story);
      cluster.stories.push({...story,parentId:cluster.id,occurrenceAnchorId,
        threadReference:{anchorReportId:anchor.id,relation,reason:sameOccurrence?accepted.relation.reason:"Shared story reference; same occurrence not established",evidence:accepted.relation.evidence}});
      (story as any).clusterMatchDiagnostics={matchedClusterId:cluster.id,rawSimilarity:accepted.relation.raw,
        resolvedScore:accepted.relation.score,rule:relation,reason:accepted.relation.reason,
        topicDiagnostics:getTopicCohesionDiagnostics(story,anchor)};
      assigned.set(story.id,cluster.stories[cluster.stories.length-1]);
      if(occurrenceAnchorId){
        const group=occurrenceMembers.get(occurrenceAnchorId);
        if(group)group.push(story);else occurrenceMembers.set(occurrenceAnchorId,[story]);
      }
      index.add(accepted.index,story);
      if(threadLinks.length)(cluster.relatedReports??=[]).push(...threadLinks);
      if(related&&related.index!==accepted.index)(cluster.relatedReports??=[]).push({leftId:story.id,rightId:related.member.id,reason:related.relation.reason});
    }else{
      const cluster:Cluster={id:"cluster_"+story.id,stories:[{...story,parentId:"cluster_"+story.id,occurrenceAnchorId:story.id}],
        embeddingSum:[...story.embedding],centroidEmbedding:normalizeEventEmbedding(story.embedding)};
      if(related)cluster.relatedReports=[{leftId:story.id,rightId:related.member.id,reason:related.relation.reason}];
      if(threadLinks.length)(cluster.relatedReports??=[]).push(...threadLinks);
      assigned.set(story.id,cluster.stories[0]);
      occurrenceMembers.set(story.id,[story]);
      index.add(clusters.length,story);clusters.push(cluster);
    }
    if(targets&&profile.pairTrace)for(const id of targets){
      const other=originals.get(id),previous=assigned.get(id);
      if(!other||!previous||id===story.id)continue;
      const source=(row:InsightStory)=>({title:row.title,summary:row.summary||"",scoped:references.get(row).scoped});
      profile.pairTrace.push({leftId:story.id,rightId:id,retrieved:retrieved!.has(id),comparison:evaluated.get(id)||null,chosenId:accepted?.member.id||null,chosenSame:acceptedSame,leftAnchor:assigned.get(story.id)?.occurrenceAnchorId||null,rightAnchor:previous.occurrenceAnchorId||null,leftSource:source(story),rightSource:source(other)});
    }
  }
  profile.associationMs=performance.now()-started-profile.preparationMs;

  return clusters;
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
