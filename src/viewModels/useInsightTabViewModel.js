import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDataset } from '../data/orchestrator/useDataset.js';
import { useMountedRef } from '../hooks/useMountedRef.js';
import { DEFAULT_CONFIG } from '../insight/src/index.ts';
import {runInsightPipeline} from '../adapters/insightObservedPipeline.js';
import {
  INSIGHT_OUTPUT_CONTRACT_VERSION,
  repairInsightResult,
} from '../insight/src/diagnostics/insightResultRepair.ts';
import { recoverInsightRuntimeQuality } from '../insight/src/diagnostics/insightRuntimeQualityGate.ts';
import { createInsightFetcher } from '../adapters/insightFetcher.js';
import { getRuntimeCapabilities } from '../runtime/runtimeCapabilities';

const CACHE_KEY = 'insight_pipeline_cache';
const CACHE_SCHEMA_VERSION = INSIGHT_OUTPUT_CONTRACT_VERSION;
const REFRESH_EVERY = 5 * 60_000;
const HIDDEN_REFRESH = 5 * 60_000;

function getInsightCacheMaxAgeMs() {
  const { isStaticHost } = getRuntimeCapabilities();
  return (isStaticHost ? 6 : 3) * 60 * 60 * 1000;
}

function normalizeStoriesById(storiesById) {
  if (storiesById instanceof Map) return storiesById;

  if (storiesById && typeof storiesById === 'object') {
    return new Map(Object.entries(storiesById));
  }

  return new Map();
}

function serializeInsightResult(data) {
  if (!data || typeof data !== 'object') return data;

  return {
    ...data,
    storiesById: data.storiesById instanceof Map
      ? Object.fromEntries(data.storiesById)
      : (data.storiesById || {}),
  };
}

function normalizeInsightResult(data) {
  if (!data || typeof data !== 'object') return null;

  const normalized = {
    ...data,
    storiesById: normalizeStoriesById(data.storiesById),
  };

  return repairInsightResult(normalized);
}

function safeGetLocalStorage() {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage || null;
  } catch {
    return null;
  }
}

function extractInsightResultFromEnvelope(envelope) {
  const data = envelope?.data;

  if (!data) return null;

  if (data.result) return normalizeInsightResult(data.result);
  if (data.insightResult) return normalizeInsightResult(data.insightResult);
  if (data.insight) return normalizeInsightResult(data.insight);
  if (Array.isArray(data.parents) || data.storiesById) return normalizeInsightResult(data);

  return null;
}

function getInsightResultParentCount(result) {
  return Array.isArray(result?.parents) ? result.parents.length : 0;
}

function hasRenderableInsightResult(result) {
  const parents = result?.parents;
  return Array.isArray(parents) && parents.length > 0;
}

function hasQualityAcceptedInsightResult(result) {
  if (!hasRenderableInsightResult(result)) return false;

  const gate = result?.runtimeQualityGate;

  if (!gate) return true;

  if (gate.attempted === true && gate.recovered !== true) {
    return false;
  }

  return true;
}

function hasCacheAcceptableInsightResult(result) {
  return hasRenderableInsightResult(result) && hasQualityAcceptedInsightResult(result);
}

function readInsightCache(now = Date.now()) {
  try {
    const storage = safeGetLocalStorage();
    if (!storage) return null;

    const raw = storage.getItem(CACHE_KEY);
    if (!raw) return null;

    const { ts, data, schemaVersion } = JSON.parse(raw);

    if (schemaVersion !== CACHE_SCHEMA_VERSION) {
      storage.removeItem(CACHE_KEY);
      return null;
    }

    if (now - Number(ts || 0) > getInsightCacheMaxAgeMs()) {
      return null;
    }

    const repaired = normalizeInsightResult(data);

    if (!repaired || !hasCacheAcceptableInsightResult(repaired)) {
      return null;
    }

    return {
      ts: Number(ts || now),
      data: repaired,
    };
  } catch {
    return null;
  }
}

function writeInsightCache(data, now = Date.now()) {
  try {
    if (!hasCacheAcceptableInsightResult(data)) return false;

    const storage = safeGetLocalStorage();
    if (!storage) return false;

    storage.setItem(CACHE_KEY, JSON.stringify({
      ts: now,
      schemaVersion: CACHE_SCHEMA_VERSION,
      data: serializeInsightResult(data),
    }));

    return true;
  } catch {
    return false;
  }
}

// A non-renderable refresh is evidence of an acquisition problem, not a
// replacement for an already usable edition. Explicit acceptance is tied to
// the dataset edition the user was viewing; a newer dataset supersedes it.
function selectInsightDisplay(datasetResult,localResult,localSource,accepted,datasetSource){
  if(accepted&&accepted.base===datasetResult&&hasRenderableInsightResult(accepted.result))return {result:accepted.result,source:accepted.source,local:true};
  if(hasRenderableInsightResult(datasetResult))return {result:datasetResult,source:datasetSource,local:false};
  return {result:localResult,source:localSource,local:true};
}
function shouldRetainInsightResult(current,next){return hasRenderableInsightResult(current)&&!hasRenderableInsightResult(next);}
function getInsightResultSignature(result) {
  const parents = Array.isArray(result?.parents) ? result.parents : [];

  return parents.map(parent => [
    parent.parentId,
    parent.canonicalHeadline,
    Number(parent.finalParentScore || 0).toFixed(3),
    (parent.childStoryIds || []).join('|'),
    (parent.clusterStoryIds || []).join('|'),
    Boolean(parent.weakTree),
  ].join(':')).join('||');
}

function hasMeaningfulInsightChange(currentResult, nextResult) {
  if (!hasRenderableInsightResult(nextResult)) return false;
  if (!hasRenderableInsightResult(currentResult)) return true;

  return getInsightResultSignature(currentResult) !== getInsightResultSignature(nextResult);
}

function getInsightEmptyStateMessage(result, source) {
  const runtimeReason = String(result?.runtimeQualityGate?.reason || '').trim();
  if (runtimeReason) return runtimeReason;

  if (source === 'unavailable') return 'No snapshot data is available and live feeds are not accessible on this host.';
  if (source === 'failed') return 'The data source failed to load. Check the diagnostics panel for details.';

  const diagnostics = result?.diagnostics || result?.coreDiagnostics || {};
  const storyCount = Number(diagnostics.storyCount || result?.storiesById?.size || 0);
  const sourceGroups = Number(diagnostics.sourceGroupCount || 0);
  const angleTypes = Number(diagnostics.visibleAngleTypeCount || diagnostics.angleTypeCount || 0);

  if (storyCount === 0) return 'No usable stories were available from the latest feed snapshot.';
  if (sourceGroups <= 1) return 'Insight clustering needs more source diversity; only one source group is currently available.';
  if (angleTypes <= 1) return 'Stories are available, but angle diversity is too low to build reliable insight clusters.';
  if (source === 'stale-snapshot') return 'Only stale snapshot data is available right now; retry after the next feed refresh.';

  return "Couldn't generate clusters from the latest news right now.";
}

function getInsightSourceLabel(source) {
  if (source === 'stale-snapshot') return 'Stale snapshot';
  if (source === 'snapshot') return 'Snapshot';
  if (source === 'cached') return 'Cached';
  if (source === 'dataset') return 'Dataset';
  if (source === 'unavailable') return 'Unavailable';
  if (source === 'failed') return 'Failed';
  if (source === 'live') return 'Live';
  if (source === 'live-sections') return 'Snapshot (Sections)';
  return 'Unknown';
}

function formatInsightAge(timestamp) {
  if (!timestamp) return 'unknown age';

  const ageMs = Date.now() - Number(timestamp);

  if (!Number.isFinite(ageMs) || ageMs < 0) return 'unknown age';

  const hours = Math.max(0, Math.round(ageMs / (60 * 60 * 1000)));

  return `${hours}h ago`;
}

function getInsightStaleLabel({ source, fetcherSnapshotTs, envelope }) {
  // Exclude envelope.fetchedAt — that is the boundary construction time, not data generation time.
  const generatedAt = envelope?.generatedAt ||
    envelope?.data?.generatedAt ||
    envelope?.data?.fetchedAt;

  if (source === 'snapshot' && generatedAt) {
    return `Pre-generated · ${formatInsightAge(generatedAt)}`;
  }

  if (source === 'stale-snapshot' && fetcherSnapshotTs) {
    // Stale snapshots run with a relaxed (but still 2-angle/2-source) floor — flag the
    // reduced quality so the front page doesn't look as authoritative as a fresh one.
    return `Pre-generated · ${formatInsightAge(fetcherSnapshotTs)} · reduced quality`;
  }

  if (source === 'cached') {
    // Show age when a pipeline-generated timestamp is available; otherwise acknowledge
    // it's cached without fabricating an age from the envelope construction time.
    return generatedAt ? `Cached · ${formatInsightAge(generatedAt)}` : 'Cached';
  }

  if (source === 'unavailable' || source === 'failed') {
    return 'Unavailable';
  }

  return null;
}

function makeInsightBoundaryEnvelope({ envelope, result, source, emptyReason }) {
  const renderable = hasRenderableInsightResult(result);
  const qualityAccepted = hasQualityAcceptedInsightResult(result);
  const degraded = renderable && !qualityAccepted;

  if (source === 'cached' && renderable) {
    return {
      ok: qualityAccepted, datasetId:'insight', source:'cache', freshness:'stale', fallbackUsed:true,
      data:{result,parents:result.parents,projectedHasRenderableInsight:true,projectedQualityAccepted:qualityAccepted},
      error:envelope?.error||null,
      validation:{passed:qualityAccepted,errors:[],warnings:['insight_cached_result']},
      diagnostics:[...(envelope?.diagnostics||[]),{event:'insight.view_model.retained_cache',severity:'warn',message:'Previously accepted Insight cache retained; current acquisition is not asserted successful.'}],
    };
  }

  if (envelope) {
    const existingValidation = envelope.validation || {};
    const existingWarnings = Array.isArray(existingValidation.warnings)
      ? existingValidation.warnings
      : [];

    return {
      ...envelope,
      ok: Boolean(envelope.ok && renderable && qualityAccepted),
      freshness: renderable ? (envelope.freshness || 'fresh') : 'empty',
      error: !renderable
        ? (envelope.error || emptyReason || 'No renderable Insight clusters')
        : degraded
          ? (envelope.error || 'Insight is available with reduced runtime quality.')
          : (envelope.error || null),
      data: {
        ...(envelope.data || {}),
        result,
        parents: result?.parents || [],
        projectedHasRenderableInsight: renderable,
        projectedQualityAccepted: qualityAccepted,
      },
      validation: {
        ...existingValidation,
        passed: Boolean(existingValidation.passed !== false && renderable && qualityAccepted),
        errors: renderable
          ? (Array.isArray(existingValidation.errors) ? existingValidation.errors : [])
          : [
              ...(Array.isArray(existingValidation.errors) ? existingValidation.errors : []),
              'insight_no_renderable_clusters',
            ],
        warnings: [
          ...existingWarnings,
          ...(degraded && !existingWarnings.includes('insight_runtime_quality_degraded')
            ? ['insight_runtime_quality_degraded']
            : []),
        ],
      },
      diagnostics: [
        ...(Array.isArray(envelope.diagnostics) ? envelope.diagnostics : []),
        {
          event: 'insight.view_model.projected_result',
          severity: !renderable || degraded ? 'warn' : 'info',
          message: !renderable
            ? 'Insight ViewModel projected an empty/non-renderable result into the boundary envelope.'
            : degraded
              ? 'Insight ViewModel retained a renderable result in degraded mode after runtime quality recovery did not meet the acceptance floor.'
              : 'Insight ViewModel projected render-ready result into the boundary envelope.',
        },
      ],
    };
  }

  return {
    ok: Boolean(renderable && qualityAccepted),
    datasetId: 'insight',
    data: {
      result,
      parents: result?.parents || [],
      projectedHasRenderableInsight: renderable,
      projectedQualityAccepted: qualityAccepted,
    },
    source,
    freshness: renderable ? (source==='stale-snapshot'||source==='cached'?'stale':'unknown') : 'empty',
    error: !renderable
      ? (emptyReason || 'No renderable Insight clusters')
      : degraded
        ? 'Insight is available with reduced runtime quality.'
        : null,
    validation: {
      passed: Boolean(renderable && qualityAccepted),
      errors: renderable ? [] : [emptyReason || 'No renderable Insight clusters'],
      warnings: degraded ? ['insight_runtime_quality_degraded'] : [],
    },
    diagnostics: [
      {
        event: 'insight.view_model.pipeline_fallback',
        severity: !renderable || degraded ? 'warn' : 'info',
        message: !renderable
          ? 'Insight ViewModel has no renderable Insight result.'
          : degraded
            ? 'Insight ViewModel retained degraded pipeline output instead of blanking the page.'
            : 'Insight ViewModel used pipeline fallback while dataset envelope was unavailable.',
      },
    ],
  };
}

function getRefreshOutcome(results) {
  const rejected = results.find(result => result.status === 'rejected');

  const fulfilledValues = results
    .filter(result => result.status === 'fulfilled')
    .map(result => result.value);

  const successfulInsight = fulfilledValues.find(value => (
    value?.ok === true &&
    (
      hasRenderableInsightResult(value.result) ||
      hasRenderableInsightResult(extractInsightResultFromEnvelope(value))
    )
  ));

  if (successfulInsight) {
    return {
      ok: true,
      degraded: fulfilledValues.some(value => value?.ok === false) || Boolean(successfulInsight.degraded),
      qualityAccepted: successfulInsight.qualityAccepted !== false,
      results,
    };
  }

  if (rejected) {
    return {
      ok: false,
      error: rejected.reason?.message || String(rejected.reason),
      results,
    };
  }

  const failedEnvelope = fulfilledValues.find(value => value?.ok === false);

  if (failedEnvelope) {
    return {
      ok: false,
      error: failedEnvelope.error || 'Insight refresh returned no usable result',
      results,
    };
  }

  return {
    ok: true,
    results,
  };
}

async function runInsightPipelineSafely(fetcherRef) {
  if (!fetcherRef.current) {
    fetcherRef.current = await createInsightFetcher();
  }

  const { fetcher, source: src, pipelineConfigOverrides, snapshotTs } = fetcherRef.current;

  const config = pipelineConfigOverrides
    ? { ...DEFAULT_CONFIG, ...pipelineConfigOverrides }
    : DEFAULT_CONFIG;

  const runtimeQuality = recoverInsightRuntimeQuality(
    repairInsightResult(await runInsightPipeline(fetcher, config)),
    src,
    config
  );

  return {
    result: runtimeQuality.result,
    source: src,
    snapshotTs,
  };
}

export function useInsightTabViewModel() {
  const {
    envelope: datasetEnvelope,
    loading: datasetLoading,
    error: datasetError,
    reload: reloadDataset,
  } = useDataset('insight');

  const mountedRef = useMountedRef();
  const fetcherRef = useRef(null);
  const hiddenAtRef = useRef(null);
  const bootstrapStartedRef = useRef(false);
  const bootstrapCacheRef = useRef({checked:false,value:null});
  const pendingPipelineRef=useRef(null);

  const [result, setResult] = useState(null);
  const [pendingResult, setPendingResult] = useState(null);
  const [acceptedResult,setAcceptedResult]=useState(null);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState('unknown');
  const [pipelineError, setPipelineError] = useState(null);

  const datasetResult = useMemo(
    () => extractInsightResultFromEnvelope(datasetEnvelope),
    [datasetEnvelope]
  );

  const renderableDatasetResult = hasRenderableInsightResult(datasetResult)
    ? datasetResult
    : null;

  const displayed=selectInsightDisplay(datasetResult,result,source,acceptedResult,datasetEnvelope?.data?.source||datasetEnvelope?.source||'unknown');
  const resultToRender=displayed.result,effectiveSource=displayed.source;
  // Never attribute a locally selected edition to a different dataset's
  // successful transport or freshness clock.
  const displayEnvelope=displayed.local&&hasRenderableInsightResult(resultToRender)&&effectiveSource!=='cached'?null:datasetEnvelope;

  const emptyReason = getInsightEmptyStateMessage(resultToRender, effectiveSource);

  const boundaryEnvelope = useMemo(() => makeInsightBoundaryEnvelope({
    envelope: displayEnvelope,
    result: resultToRender,
    source: effectiveSource,
    emptyReason,
  }), [displayEnvelope, emptyReason, effectiveSource, resultToRender]);

  const staleLabel = getInsightStaleLabel({
    source: effectiveSource,
    fetcherSnapshotTs: fetcherRef.current?.snapshotTs,
    envelope: displayEnvelope,
  });

  const runPipeline = useCallback(async (background = false) => {
    try {
      setPipelineError(null);

      if (!background && !resultToRender) {
        setLoading(true);
      }

      const {
        result: nextResult,
        source: nextSource,
      } = await (pendingPipelineRef.current ||= runInsightPipelineSafely(fetcherRef).finally(()=>{pendingPipelineRef.current=null;}));

      if (!mountedRef.current) return null;

      const renderable = hasRenderableInsightResult(nextResult);
      const qualityAccepted = hasQualityAcceptedInsightResult(nextResult);

      if (shouldRetainInsightResult(resultToRender,nextResult)) {
        setPipelineError('Insight refresh returned no renderable parents; previous edition retained.');
      } else if (background && hasRenderableInsightResult(resultToRender)) {
        if (hasMeaningfulInsightChange(resultToRender, nextResult)) {
          setPendingResult({
            result: nextResult,
            source: nextSource,
            base:datasetResult,
          });
        } else if (!renderableDatasetResult) {
          setResult(nextResult);
          setSource(nextSource);
        }

        if (hasCacheAcceptableInsightResult(nextResult)) {
          writeInsightCache(nextResult);
        }
      } else {
        setResult(nextResult);
        setSource(nextSource);
        if(renderable)setAcceptedResult({result:nextResult,source:nextSource,base:datasetResult});

        if (hasCacheAcceptableInsightResult(nextResult)) {
          writeInsightCache(nextResult);
        }
      }

      return {
        ok: renderable,
        degraded: renderable && !qualityAccepted,
        result: nextResult,
        source: nextSource,
        qualityAccepted,
        error: renderable ? null : 'Insight pipeline returned no renderable parents',
      };
    } catch (error) {
      const message = error?.message || String(error);

      console.error('[useInsightTabViewModel] Pipeline failed:', error);

      if (mountedRef.current) {
        setPipelineError(message);
      }

      return {
        ok: false,
        error: message,
      };
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [mountedRef, renderableDatasetResult, resultToRender,datasetResult]);

  const refresh = useCallback(async (background = false, options = {}) => {
    const { forcePipeline = false } = options;

    const datasetRefresh = await reloadDataset(true).catch(error => ({
      ok: false,
      error: error?.message || String(error),
    }));

    const nextDatasetResult = extractInsightResultFromEnvelope(datasetRefresh);

    if (hasRenderableInsightResult(nextDatasetResult) && !forcePipeline) {
      return {
        ok: true,
        source: 'dataset',
        envelope: datasetRefresh,
      };
    }

    const pipelineRefresh = await runPipeline(background);

    return getRefreshOutcome([
      { status: 'fulfilled', value: datasetRefresh },
      { status: 'fulfilled', value: pipelineRefresh },
    ]);
  }, [reloadDataset, runPipeline]);

  useEffect(() => {
    if (bootstrapStartedRef.current) return;

    // Do not make a previously accepted cache wait for network/pipeline work.
    // The already-running dataset remains authoritative when it delivers content.
    if (renderableDatasetResult) {
      bootstrapStartedRef.current = true;
      setLoading(false);
      return;
    }
    if (!bootstrapCacheRef.current.checked) {
      const cached = readInsightCache();
      bootstrapCacheRef.current = {checked:true,value:cached};
      if (cached?.data && hasCacheAcceptableInsightResult(cached.data)) {
        setResult(cached.data);
        setSource('cached');
        setLoading(false);
      }
    }
    if (datasetLoading) return;
    bootstrapStartedRef.current = true;
    // One acquisition already ran. Retain usable cache instead of immediately
    // starting a second forced acquisition; normal refresh/manual retry remain.
    if (bootstrapCacheRef.current.value?.data) return;

    // The dataset loader already ran the same pipeline. Keep its raw evidence
    // and terminal empty/degraded outcome instead of automatically rerunning it.
    // Manual refresh and unavailable-result fallback remain available.
    if (datasetResult || datasetEnvelope?.datasetId==='insight') {
      setResult(datasetResult);
      setSource(datasetEnvelope?.data?.source || datasetEnvelope?.source || 'unknown');
      setLoading(false);
      return;
    }
    runPipeline(false);
  }, [datasetLoading, datasetResult, datasetEnvelope?.data?.source, datasetEnvelope?.source, renderableDatasetResult, refresh, runPipeline]);

  useEffect(() => {
    if (!renderableDatasetResult) return;

    setResult(renderableDatasetResult);
    setSource(datasetEnvelope?.data?.source || datasetEnvelope?.source || 'unknown');
    setLoading(false);
  }, [datasetEnvelope?.source, datasetEnvelope?.data?.source, renderableDatasetResult]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (mountedRef.current) {
        refresh(true);
      }
    }, REFRESH_EVERY);

    return () => clearInterval(timer);
  }, [mountedRef, refresh]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;

    function handleVisibilityChange() {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        return;
      }

      const hiddenMs = hiddenAtRef.current ? Date.now() - hiddenAtRef.current : 0;

      if (hiddenMs > HIDDEN_REFRESH) {
        fetcherRef.current = null;
        refresh(true);
      }

      hiddenAtRef.current = null;
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [refresh]);

  const acceptPending = useCallback(() => {
    if (pendingResult&&pendingResult.base===datasetResult) {
      setAcceptedResult(pendingResult);
      setResult(pendingResult.result);
      setSource(pendingResult.source);

      if (hasCacheAcceptableInsightResult(pendingResult.result)) {
        writeInsightCache(pendingResult.result);
      }
    }

    setPendingResult(null);
  }, [pendingResult,datasetResult]);

  const dismissPending = useCallback(() => {
    setPendingResult(null);
  }, []);

  const combinedLoading = !hasRenderableInsightResult(resultToRender) && Boolean(loading || datasetLoading);
  const hasResult = hasRenderableInsightResult(resultToRender);
  const error = hasResult ? null : (datasetError || pipelineError || boundaryEnvelope?.error || null);
  const qualityAccepted = hasQualityAcceptedInsightResult(resultToRender);
  const degraded = hasResult && !qualityAccepted;

  return {
    envelope: boundaryEnvelope,
    datasetEnvelope,
    datasetLoading,
    pipelineLoading:loading,
    result: resultToRender,
    pendingResult:pendingResult?.base===datasetResult?pendingResult:null,
    loading: combinedLoading,
    source: effectiveSource,
    sourceLabel: getInsightSourceLabel(effectiveSource),
    staleLabel,
    emptyReason,
    error,
    refresh,
    runPipeline,
    acceptPending,
    dismissPending,
    hasResult,
    qualityAccepted,
    degraded,
    // Expose raw pipeline result for partial rendering when clustering fails.
    // Only populated when hasResult is false so callers don't need to guard.
    rawStoryCount: hasResult ? 0 : (result?.storiesById?.size || 0),
    rawResult: hasResult ? null : result,
    sourceInfo: {
      source: effectiveSource,
      label: getInsightSourceLabel(effectiveSource),
      staleLabel,
    },
    freshness: boundaryEnvelope?.freshness || null,
    slo: boundaryEnvelope?.slo || null,
    warnings: [
      ...(Array.isArray(boundaryEnvelope?.validation?.warnings) ? boundaryEnvelope.validation.warnings : []),
      ...(Array.isArray(boundaryEnvelope?.slo?.warnings) ? boundaryEnvelope.slo.warnings : []),
    ],
    diagnostics: boundaryEnvelope?.diagnostics || [],
  };
}

export const __insightViewModelInternalsForTest = {
  CACHE_KEY,
  CACHE_SCHEMA_VERSION,
  REFRESH_EVERY,
  HIDDEN_REFRESH,
  getInsightCacheMaxAgeMs,
  normalizeStoriesById,
  serializeInsightResult,
  normalizeInsightResult,
  readInsightCache,
  writeInsightCache,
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
  selectInsightDisplay,
  shouldRetainInsightResult,
};
