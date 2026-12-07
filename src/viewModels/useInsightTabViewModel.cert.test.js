import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import {
  __insightViewModelInternalsForTest,
} from './useInsightTabViewModel.js';

const {
  CACHE_KEY,
  CACHE_SCHEMA_VERSION,
  REFRESH_EVERY,
  HIDDEN_REFRESH,
  normalizeStoriesById,
  serializeInsightResult,
  restoreInsightCollections,
  extractInsightResultFromEnvelope,
  getInsightResultParentCount,
  hasRenderableInsightResult,
  hasQualityAcceptedInsightResult,
  hasCacheAcceptableInsightResult,
  getInsightResultSignature,
  hasMeaningfulInsightChange,
  getInsightEmptyStateMessage,
  getInsightSourceLabel,
  formatInsightAge,
  getInsightStaleLabel,
  makeInsightBoundaryEnvelope,
  getRefreshOutcome,
} = __insightViewModelInternalsForTest;

describe('useInsightTabViewModel static checks', () => {
  const src = fs.readFileSync('src/viewModels/useInsightTabViewModel.js', 'utf8');

  it('uses insight dataset and owns pipeline orchestration', () => {
    expect(src).toContain("useDataset('insight')");
    expect(src).toContain('runInsightPipeline');
    expect(src).toContain('createInsightFetcher');
    expect(src).toContain('recoverInsightRuntimeQuality');
    expect(src).toContain('repairInsightResult');
  });

  it('owns cache, pending result, interval, and visibility refresh', () => {
    expect(src).toContain('readInsightCache');
    expect(src).toContain('writeInsightCache');
    expect(src).toContain('pendingResult');
    expect(src).toContain('setInterval');
    expect(src).toContain('visibilitychange');
  });

  it('waits for dataset loading before local pipeline fallback', () => {
    expect(src).toContain('bootstrapStartedRef');
    expect(src).toContain('if (datasetLoading)');
    expect(src.indexOf('const cached=readInsightCache()')).toBeLessThan(src.indexOf('if (datasetLoading)'));
    expect(src).toContain('writeInsightCache(renderableDatasetResult)');
  });

  it('guards browser and mounted state', () => {
    expect(src).toContain('useMountedRef');
    expect(src).toContain("typeof document === 'undefined'");
    expect(src).toContain("typeof window === 'undefined'");
  });

  it('distinguishes renderable from quality accepted and cache acceptable', () => {
    expect(src).toContain('hasRenderableInsightResult');
    expect(src).toContain('hasQualityAcceptedInsightResult');
    expect(src).toContain('hasCacheAcceptableInsightResult');
  });

  it('uses meaningful result signatures for fresh result detection', () => {
    expect(src).toContain('getInsightResultSignature');
    expect(src).toContain('hasMeaningfulInsightChange');
  });

  it('supports degraded refresh outcome and explicit pipeline refresh', () => {
    expect(src).toContain('getRefreshOutcome');
    expect(src).toContain('forcePipeline');
  });
});

describe('Insight ViewModel internals', () => {
  it('refetches a prior capped-intake cache while preserving personal recovery data', () => {
    const now = Date.now();
    const storage = new Map([
      [CACHE_KEY, JSON.stringify({ ts: now, schemaVersion: 'insight-output-contract-v5-eligible-child-links',
        data: { parents: [{ parentId: 'old-capped-parent' }], storiesById: {}, runtimeQualityGate: { attempted: false } } })],
      ['nw_planner_seed_recovery_v1', 'preserved-recovery'],
      ['upAhead_planner', 'preserved-planner'],
    ]);
    vi.stubGlobal('window', { localStorage: {
      getItem: key => storage.get(key) ?? null,
      removeItem: key => storage.delete(key),
    } });
    try {
      expect(__insightViewModelInternalsForTest.readInsightCache(now)).toBeNull();
      expect(storage.has(CACHE_KEY)).toBe(false);
      expect(storage.get('nw_planner_seed_recovery_v1')).toBe('preserved-recovery');
      expect(storage.get('upAhead_planner')).toBe('preserved-planner');
    } finally { vi.unstubAllGlobals(); }
  });
  it('defines cache and refresh constants', () => {
    expect(CACHE_KEY).toBe('insight_pipeline_cache');
    expect(CACHE_SCHEMA_VERSION).toBeTruthy();
    expect(REFRESH_EVERY).toBe(5 * 60_000);
    expect(HIDDEN_REFRESH).toBe(5 * 60_000);
  });

  it('normalizes storiesById from object to Map', () => {
    const result = normalizeStoriesById({
      a: { title: 'A' },
    });

    expect(result instanceof Map).toBe(true);
    expect(result.get('a').title).toBe('A');
  });

  it('serializes Map storiesById to object', () => {
    const result = serializeInsightResult({
      parents: [],
      storiesById: new Map([['a', { title: 'A' }]]),
    });

    expect(result.storiesById.a.title).toBe('A');
  });

  it('extracts insight result from dataset envelope result field', () => {
    const result = extractInsightResultFromEnvelope({
      data: {
        result: {
          parents: [{ parentId: 'p1' }],
          storiesById: {},
        },
      },
    });

    expect(result.parents).toHaveLength(1);
    expect(result.storiesById instanceof Map).toBe(true);
  });

  it('extracts the canonical data.insight payload emitted by insightDataset', () => {
    const result = extractInsightResultFromEnvelope({
      data: {
        insight: {
          parents: [{ parentId: 'p-dataset' }],
          storiesById: {
            s1: { id: 's1', title: 'Dataset story' },
          },
        },
      },
    });

    expect(result.parents).toHaveLength(1);
    expect(result.parents[0].parentId).toBe('p-dataset');
    expect(result.storiesById instanceof Map).toBe(true);
    expect(result.storiesById.get('s1').title).toBe('Dataset story');
  });

  it('counts result parents safely', () => {
    expect(getInsightResultParentCount({ parents: [1, 2] })).toBe(2);
    expect(getInsightResultParentCount({})).toBe(0);
  });

  it('does not treat zero-parent dataset result as renderable', () => {
    expect(hasRenderableInsightResult({ parents: [] })).toBe(false);
  });

  it('treats parent-bearing result as renderable', () => {
    expect(hasRenderableInsightResult({ parents: [{ parentId: 'p1' }] })).toBe(true);
  });

  it('renders but does not cache runtime-quality rejected result', () => {
    const weak = {
      parents: [{ parentId: 'p1' }],
      runtimeQualityGate: {
        attempted: true,
        recovered: false,
        reason: 'relaxed-tree recovery could not produce acceptable output',
      },
    };

    expect(hasRenderableInsightResult(weak)).toBe(true);
    expect(hasQualityAcceptedInsightResult(weak)).toBe(false);
    expect(hasCacheAcceptableInsightResult(weak)).toBe(false);
  });

  it('treats accepted first-pass result as cacheable', () => {
    const good = {
      parents: [{ parentId: 'p1' }],
      runtimeQualityGate: {
        attempted: false,
        recovered: false,
      },
    };

    expect(hasQualityAcceptedInsightResult(good)).toBe(true);
    expect(hasCacheAcceptableInsightResult(good)).toBe(true);
  });

  it('detects meaningful insight change even when parent count is unchanged', () => {
    const a = {
      parents: [
        {
          parentId: 'p1',
          canonicalHeadline: 'A',
          finalParentScore: 0.5,
          childStoryIds: ['a', 'b'],
          clusterStoryIds: ['a', 'b', 'c'],
        },
      ],
    };

    const b = {
      parents: [
        {
          parentId: 'p1',
          canonicalHeadline: 'A updated',
          finalParentScore: 0.7,
          childStoryIds: ['a', 'b', 'd'],
          clusterStoryIds: ['a', 'b', 'd'],
        },
      ],
    };

    expect(getInsightResultSignature(a)).not.toBe(getInsightResultSignature(b));
    expect(hasMeaningfulInsightChange(a, b)).toBe(true);
  });

  it('builds empty state messages from runtime quality reason', () => {
    expect(getInsightEmptyStateMessage({
      runtimeQualityGate: {
        reason: 'Low quality',
      },
    }, 'live')).toBe('Low quality');
  });

  it('labels insight sources', () => {
    expect(getInsightSourceLabel('stale-snapshot')).toBe('Stale snapshot');
    expect(getInsightSourceLabel('snapshot')).toBe('Snapshot');
    expect(getInsightSourceLabel('cached')).toBe('Cached');
    expect(getInsightSourceLabel('dataset')).toBe('Dataset');
    expect(getInsightSourceLabel('live')).toBe('Live');
  });

  it('formats age labels', () => {
    const now = Date.now();
    expect(formatInsightAge(now - 2 * 60 * 60 * 1000)).toBe('2h ago');
  });

  it('keeps stale snapshot label as pre-generated, not cached', () => {
    const label = getInsightStaleLabel({
      source: 'stale-snapshot',
      fetcherSnapshotTs: Date.now(),
      envelope: null,
    });

    expect(label).toContain('Pre-generated ·');
  });

  it('marks zero-parent boundary envelope as not ok', () => {
    const result = makeInsightBoundaryEnvelope({
      envelope: null,
      result: {
        parents: [],
        storiesById: new Map(),
      },
      source: 'pipeline',
      emptyReason: 'No renderable Insight clusters',
    });

    expect(result.ok).toBe(false);
    expect(result.validation.passed).toBe(false);
    expect(result.data.projectedHasRenderableInsight).toBe(false);
  });

  it('keeps quality-rejected parent output renderable as degraded instead of empty', () => {
    const result = makeInsightBoundaryEnvelope({
      envelope: {
        ok: true,
        freshness: 'fresh',
        data: {},
        validation: { passed: true, errors: [], warnings: [] },
      },
      result: {
        parents: [{ parentId: 'p1' }],
        runtimeQualityGate: {
          attempted: true,
          recovered: false,
        },
      },
      source: 'live',
      emptyReason: 'No renderable Insight clusters',
    });

    expect(result.ok).toBe(false);
    expect(result.freshness).toBe('fresh');
    expect(result.data.projectedHasRenderableInsight).toBe(true);
    expect(result.data.projectedQualityAccepted).toBe(false);
    expect(result.validation.warnings).toContain('insight_runtime_quality_degraded');
  });

  it('returns successful degraded refresh when pipeline succeeds after dataset failure', () => {
    const outcome = getRefreshOutcome([
      {
        status: 'fulfilled',
        value: { ok: false, error: 'Dataset failed' },
      },
      {
        status: 'fulfilled',
        value: {
          ok: true,
          degraded: true,
          result: { parents: [{ parentId: 'p1' }] },
        },
      },
    ]);

    expect(outcome.ok).toBe(true);
    expect(outcome.degraded).toBe(true);
  });
});

describe('Insight persistence evidence', () => {
  it('round trips eligible, hidden and excluded evidence with exact IDs and reasons', () => {
    const original = {
      parents: [],
      storiesById: new Map([['a', { title: 'A' }]]),
      eligibleStoryIds: new Set(['a']),
      hiddenIds: new Set(['hidden']),
      excludedEvidence: new Map([['excluded', { reason: 'event-conflict' }]]),
    };
    const result = restoreInsightCollections(JSON.parse(JSON.stringify(serializeInsightResult(original))));
    expect(result.storiesById).toEqual(original.storiesById);
    expect(result.eligibleStoryIds).toEqual(original.eligibleStoryIds);
    expect(result.hiddenIds).toEqual(original.hiddenIds);
    expect(result.excludedEvidence).toEqual(original.excludedEvidence);
    expect(result.cacheEvidenceIncomplete).toBeUndefined();
  });
  it('retains usable old caches with an advisory, without inventing eligible membership', () => {
    const result = restoreInsightCollections({
      parents: [{ parentId: 'retained' }], storiesById: {},
      eligibleStoryIds: {}, hiddenIds: {}, excludedEvidence: {},
    });
    expect(result.parents).toHaveLength(1);
    expect(result.eligibleStoryIds).toBeUndefined();
    expect(result.excludedEvidence).toBeUndefined();
    expect(result.cacheEvidenceIncomplete).toBe(true);
    const projected = makeInsightBoundaryEnvelope({ result, source: 'cached', envelope: null });
    expect(projected.ok).toBe(true);
    expect(projected.validation.warnings).toContain('insight_cached_membership_evidence_unavailable');
  });
});

describe('Insight presentation ownership',()=>{
  const {selectInsightPresentation}=__insightViewModelInternalsForTest;
  it('displays an accepted local result over the same retained dataset',()=>{
    const dataset={result:{parents:[{parentId:'old'}]},snapshotTs:100};
    const local={result:{parents:[{parentId:'accepted'}]},snapshotTs:100,against:dataset};
    expect(selectInsightPresentation(dataset,local)).toBe(local);
    expect(selectInsightPresentation({...dataset},local)).not.toBe(local);
  });
  it('retains newer actual publication and never adopts a known older one',()=>{
    const dataset={snapshotTs:200},older={snapshotTs:100,against:dataset},newer={snapshotTs:300};
    expect(selectInsightPresentation(dataset,older)).toBe(dataset);
    expect(selectInsightPresentation(dataset,newer)).toBe(newer);
    expect(selectInsightPresentation(null,newer)).toBe(newer);
  });
  it('does not let unknown-clock retained output outrank a new dataset',()=>{
    const current={snapshotTs:200},old={snapshotTs:null,against:{snapshotTs:100}};
    expect(selectInsightPresentation(current,old)).toBe(current);
  });
});


describe('reconciled terminal acquisition and retained reading',()=>{
  const {shouldRetainInsightResult,hasTerminalInsightDataset}=__insightViewModelInternalsForTest;
  it('does not discard a visible edition for an empty refresh',()=>{
    const current={parents:[{id:'p1'}]},empty={parents:[]};
    expect(shouldRetainInsightResult(current,empty)).toBe(true);
    expect(shouldRetainInsightResult(null,empty)).toBe(false);
    expect(shouldRetainInsightResult(current,{parents:[{id:'p2'}]})).toBe(false);
  });
  it('recognizes a terminal dataset envelope even without a pipeline payload',()=>{
    expect(hasTerminalInsightDataset({datasetId:'insight',ok:false},null)).toBe(true);
    expect(hasTerminalInsightDataset(null,{parents:[]})).toBe(true);
    expect(hasTerminalInsightDataset({error:'transport exception'},null)).toBe(false);
  });
});
