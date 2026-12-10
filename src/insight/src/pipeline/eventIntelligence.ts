import type { InsightStory } from "../types";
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
