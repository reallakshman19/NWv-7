import type { InsightStory, InsightParent } from "../types";
import type { DuplicateDecisionReason } from "../dedup/dedup";

// Store a directed suppression relation, separate from eligible ranking evidence.
export interface ReportSuppression {
  keptId: string;
  reason: DuplicateDecisionReason;
  story: InsightStory;
}
export interface ReportLineage extends ReportSuppression {
  id: string;
  survivorId: string | null;
  parentId: string | null;
  state: "resolved" | "excluded" | "unresolved";
}

/** Resolve promotions transitively; never invent a parent for excluded reports. */
export function resolveReportLineage(
  edges: Map<string, ReportSuppression>,
  eligible: Map<string, InsightStory>,
  hardHidden: Set<string>
): ReportLineage[] {
  return [...edges].filter(([id]) => hardHidden.has(id)).map(([id, edge]) => {
    const visited = new Set([id]);
    let survivor = edge.keptId;
    while (!eligible.has(survivor) && edges.has(survivor) && !visited.has(survivor)) {
      visited.add(survivor);
      survivor = edges.get(survivor)!.keptId;
    }
    if (visited.has(survivor)) {
      return { ...edge, id, survivorId: null, parentId: null, state: "unresolved" };
    }
    const parentId = eligible.get(survivor)?.parentId || null;
    return { ...edge, id, survivorId: survivor, parentId,
      state: parentId ? "resolved" : "excluded" };
  });
}

/** Accumulate vectors before normalization: the running direction is NOT a sum. */
export function accumulateEventEmbedding(sum: number[], vector: number[]): number[] {
  if (!vector.length) return sum;
  if (!sum.length) return [...vector];
  if (sum.length !== vector.length) return sum;
  return sum.map((value, i) => value + vector[i]);
}
export function normalizeEventEmbedding(sum: number[]): number[] {
  const length = Math.sqrt(sum.reduce((total, value) => total + value * value, 0));
  return length > 0 ? sum.map(value => value / length) : [...sum];
}

/** Reader transport deliberately excludes per-parent ranking debug graphs. */
export type CatalogParent = Pick<InsightParent,"parentId"|"canonicalHeadline"|"canonicalSummary"|
  "clusterStoryIds"|"childStoryIds"|"hiddenDuplicateIds"|"keyEntities"|"keyPlaces"|"keyVerbs"|
  "finalParentScore"|"weakTree"|"impactScore">;
export function compactCatalog(parents:InsightParent[]):CatalogParent[]{
  return parents.map(({parentId,canonicalHeadline,canonicalSummary,clusterStoryIds,childStoryIds,
    hiddenDuplicateIds,keyEntities,keyPlaces,keyVerbs,finalParentScore,weakTree,impactScore})=>({
    parentId,canonicalHeadline,canonicalSummary,clusterStoryIds,childStoryIds,hiddenDuplicateIds,
    keyEntities,keyPlaces,keyVerbs,finalParentScore,weakTree,impactScore,
  }));
}
export interface RelatedOccurrence {leftId:string;rightId:string;leftParentId:string;rightParentId:string;reason:string;relation?:"thread"|"related";evidence?:string[]}
export function resolveRelatedOccurrences(
  links:Array<{leftId:string;rightId:string;reason:string;relation?:"thread"|"related";evidence?:string[]}>,eligible:Map<string,InsightStory>
):RelatedOccurrence[]{
  const result=new Map<string,RelatedOccurrence>();
  for(const link of links){
    const leftParentId=eligible.get(link.leftId)?.parentId,rightParentId=eligible.get(link.rightId)?.parentId;
    if(!leftParentId||!rightParentId||leftParentId===rightParentId)continue;
    const key=link.relation==="thread"?"thread:"+[link.leftId,link.rightId].sort().join("|"):"related:"+[leftParentId,rightParentId].sort().join("|");
    if(!result.has(key))result.set(key,{...link,leftParentId,rightParentId});
  }
  return [...result.values()];
}

// Separate internal witnesses from the longstanding cross-parent contract.
export function resolveInternalThreadWitnesses(
 links:Parameters<typeof resolveRelatedOccurrences>[0],eligible:Map<string,InsightStory>
):RelatedOccurrence[]{
 const result=new Map<string,RelatedOccurrence>();
 for(const link of links){
  if(link.relation!=="thread"||link.leftId===link.rightId)continue;
  const left=eligible.get(link.leftId),right=eligible.get(link.rightId);
  if(!left?.parentId||left.parentId!==right?.parentId||!left.occurrenceAnchorId||!right.occurrenceAnchorId||left.occurrenceAnchorId===right.occurrenceAnchorId)continue;
  const key=[link.leftId,link.rightId].sort().join("|");
  if(!result.has(key))result.set(key,{...link,leftParentId:left.parentId,rightParentId:right.parentId});
 }
 return [...result.values()];
}
