import {pruneInsightResult} from '../services/insightRetentionResult.js';
import {useInsightRetentionProjection} from './useInsightRetentionProjection.js';
import {storeStoryRegistry} from '../services/insightStoryRegistry.js';
import { insightEvidenceRevisionSignature } from '../services/insightEventBriefing.js';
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
import {loadInsightRankAuthority} from '../adapters/insightRankedEvidence.js';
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
    excludedEvidence: data.excludedEvidence instanceof Map
      ? [...data.excludedEvidence] : data.excludedEvidence,
    eligibleStoryIds: data.eligibleStoryIds instanceof Set
      ? [...data.eligibleStoryIds] : data.eligibleStoryIds,
    hiddenIds: data.hiddenIds instanceof Set
      ? [...data.hiddenIds] : data.hiddenIds,
  };
}

// JSON cannot represent Maps or Sets. Restore evidence before repairing links.
// Legacy caches remain usable, but absent evidence must not be called complete.
function restoreInsightCollections(data) {
  const normalized = { ...data, storiesById: normalizeStoriesById(data.storiesById) };
  let incomplete = Boolean(data.cacheEvidenceIncomplete);
  const excluded = data.excludedEvidence;
  if (excluded instanceof Map) normalized.excludedEvidence = excluded;
  else if (Array.isArray(excluded) && excluded.every(entry =>
    Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string')) {
    normalized.excludedEvidence = new Map(excluded);
  } else {
    delete normalized.excludedEvidence;
    incomplete = true;
  }
  for (const key of ['eligibleStoryIds', 'hiddenIds']) {
    const value = data[key];
    if (value instanceof Set) normalized[key] = value;
    else if (Array.isArray(value) && value.every(id => typeof id === 'string')) normalized[key] = new Set(value);
    else {
      delete normalized[key];
      incomplete = true;
    }
  }
  if (incomplete) normalized.cacheEvidenceIncomplete = true;
  return normalized;
}

function normalizeInsightResult(data) {
  if (!data || typeof data !== 'object') return null;

  return repairInsightResult(restoreInsightCollections(data));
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

// Preserve the selected reading result independently of transport state.
function selectInsightPresentation(dataset, local) {
  if (!dataset) return local;
  if (!local) return dataset;
  const a=Number(dataset.snapshotTs), b=Number(local.snapshotTs);
  if(a>0&&b>0&&a!==b)return b>a?local:dataset;
  return local.against===dataset?local:dataset;
}

function shouldRetainInsightResult(current,next){return hasRenderableInsightResult(current)&&!hasRenderableInsightResult(next);}
function hasTerminalInsightDataset(envelope,result){return Boolean(result||envelope?.datasetId==='insight');}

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

    const repaired = pruneInsightResult(normalizeInsightResult(data),now);

    if (!repaired || !hasCacheAcceptableInsightResult(repaired)) {
      storage.removeItem(CACHE_KEY);return null;
    }
    storage.setItem(CACHE_KEY,JSON.stringify({ts,schemaVersion,data:serializeInsightResult(repaired)}));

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
    data=pruneInsightResult(data,now);
    if (!hasCacheAcceptableInsightResult(data)) return false;

    const storage = safeGetLocalStorage();
    if (!storage) return false;

    storeStoryRegistry(data.storyRegistry);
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

function getInsightResultSignature(result) {
  const parents = Array.isArray(result?.parents) ? result.parents : [];

  return parents.map(parent => [
    parent.parentId,
    parent.canonicalHeadline,
    Number(parent.finalParentScore || 0).toFixed(3),
    (parent.childStoryIds || []).join('|'),
    (parent.clusterStoryIds || []).join('|'),
    Boolean(parent.weakTree),
  ].join(':')).join('||') + '::' + insightEvidenceRevisionSignature(result) + '::' + JSON.stringify((result?.topStoriesAuthority?.rows||[]).map(({rank,story})=>[rank,story?.canonicalUrl,story?.publishedAt]));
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
          ...(result?.cacheEvidenceIncomplete && !existingWarnings.includes('insight_cached_membership_evidence_unavailable')
            ? ['insight_cached_membership_evidence_unavailable'] : []),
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
    freshness: renderable ? 'fresh' : 'empty',
    error: !renderable
      ? (emptyReason || 'No renderable Insight clusters')
      : degraded
        ? 'Insight is available with reduced runtime quality.'
        : null,
    validation: {
      passed: Boolean(renderable && qualityAccepted),
      errors: renderable ? [] : [emptyReason || 'No renderable Insight clusters'],
      warnings: [
        ...(degraded ? ['insight_runtime_quality_degraded'] : []),
        ...(result?.cacheEvidenceIncomplete ? ['insight_cached_membership_evidence_unavailable'] : []),
      ],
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

async function runInsightPipelineSafely(signal,previousResult) {
  signal.throwIfAborted();
  const {fetcher,source:src,pipelineConfigOverrides,snapshotTs}=await createInsightFetcher({rankAuthority:loadInsightRankAuthority()});
  signal.throwIfAborted();

  const config = pipelineConfigOverrides
    ? { ...DEFAULT_CONFIG, ...pipelineConfigOverrides }
    : DEFAULT_CONFIG;

  const raw=await runInsightPipeline(fetcher,config,undefined,undefined,{signal,previousResult,observedAt:snapshotTs});
  signal.throwIfAborted();
  // Runtime quality recovery already performs the output repair.
  const runtimeQuality=recoverInsightRuntimeQuality(raw,src,config);

  return {
    result: {...runtimeQuality.result,sourceSnapshotTs:snapshotTs},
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
  const hiddenAtRef = useRef(null);
  const bootstrapStartedRef = useRef(false);
  const cacheReadRef=useRef(false);
  const pendingPipelineRef=useRef(null);
  const requestOwner=useRef(0),latestDataset=useRef(null),latestPresentation=useRef(null);

  const [result, setResult] = useState(null);
  const [pendingResult, setPendingResult] = useState(null);
  const [localPresentation,setLocalPresentation]=useState(null);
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

  const datasetPresentation=useMemo(()=>renderableDatasetResult?{
    result:renderableDatasetResult,
    source:datasetEnvelope?.data?.source||datasetEnvelope?.source||'unknown',
    snapshotTs:datasetEnvelope?.data?.raw?.fetcherInfo?.snapshotTs??renderableDatasetResult.sourceSnapshotTs,
    envelope:datasetEnvelope,
  }:null,[renderableDatasetResult,datasetEnvelope]);
  const presentation=selectInsightPresentation(datasetPresentation,localPresentation);
  latestDataset.current=datasetPresentation;
  latestPresentation.current=presentation;
  const resultToRender=useInsightRetentionProjection(presentation?.result||result);
  const effectiveSource=presentation?.source||source;
  const presentationEnvelope=presentation?(presentation.envelope||null):datasetEnvelope;

  const emptyReason = getInsightEmptyStateMessage(resultToRender, effectiveSource);

  const boundaryEnvelope = useMemo(() => makeInsightBoundaryEnvelope({
    envelope:presentationEnvelope,
    result:resultToRender,
    source:effectiveSource,
    emptyReason,
  }),[presentationEnvelope,emptyReason,effectiveSource,resultToRender]);

  const staleLabel = getInsightStaleLabel({
    source: effectiveSource,
    fetcherSnapshotTs:presentation?.snapshotTs,
    envelope:presentationEnvelope,
  });

  const beginRequest=useCallback(()=>{
    const owner=++requestOwner.current;
    pendingPipelineRef.current?.abort();
    pendingPipelineRef.current=null;
    setPendingResult(null);
    return owner;
  },[]);
  const commitLocal=useCallback(candidate=>{
    latestPresentation.current=candidate;
    setLocalPresentation(candidate);
    setResult(candidate.result);
    setSource(candidate.source);
    if(hasCacheAcceptableInsightResult(candidate.result))writeInsightCache(candidate.result);
  },[]);
  useEffect(()=>()=>{requestOwner.current++;pendingPipelineRef.current?.abort();},[]);

  const runPipeline=useCallback(async(background=false,owner=beginRequest())=>{
    if(!mountedRef.current||owner!==requestOwner.current)return {ok:false,superseded:true};
    const controller=new AbortController();
    pendingPipelineRef.current=controller;
    const against=latestDataset.current;
    const current=latestPresentation.current?.result||resultToRender;
    const isCurrent=()=>mountedRef.current&&owner===requestOwner.current&&!controller.signal.aborted;
    try{
      setPipelineError(null);
      if(!background&&!current)setLoading(true);
      const next=await runInsightPipelineSafely(controller.signal,current);
      if(!isCurrent())return {ok:false,superseded:true};
      const candidate={...next,against,owner};
      const dataset=latestDataset.current;
      const visible=latestPresentation.current;
      const oldClock=Number(visible?.snapshotTs),newClock=Number(candidate.snapshotTs);
      if(shouldRetainInsightResult(visible?.result||current,candidate.result)){
        const error='Insight refresh returned no renderable parents; previous edition retained.';
        setPipelineError(error);
        return {ok:false,retained:true,error};
      }
      if(selectInsightPresentation(dataset,candidate)!==candidate||
         (oldClock>0&&newClock>0&&newClock<oldClock))return {ok:false,superseded:true};
      const renderable=hasRenderableInsightResult(candidate.result);
      const qualityAccepted=hasQualityAcceptedInsightResult(candidate.result);
      if(renderable){
        if(background&&hasRenderableInsightResult(current)&&hasMeaningfulInsightChange(current,candidate.result))
          setPendingResult(candidate);
        else commitLocal(candidate);
      }else if(!hasRenderableInsightResult(latestPresentation.current?.result||current)){
        setResult(candidate.result);setSource(candidate.source);
      }
      return {ok:renderable,degraded:renderable&&!qualityAccepted,result:candidate.result,
        source:candidate.source,qualityAccepted,error:renderable?null:'Insight pipeline returned no renderable parents'};
    }catch(error){
      if(!isCurrent())return {ok:false,superseded:true};
      const message=error?.message||String(error);
      console.error('[useInsightTabViewModel] Pipeline failed:',error);
      setPipelineError(message);return {ok:false,error:message};
    }finally{
      if(pendingPipelineRef.current===controller)pendingPipelineRef.current=null;
      if(isCurrent())setLoading(false);
    }
  },[beginRequest,commitLocal,mountedRef,resultToRender]);

  const refresh=useCallback(async(background=false,options={})=>{
    const owner=beginRequest();
    setPipelineError(null);
    // Explicit pipeline refresh must not run the same expensive dataset first.
    if(options.forcePipeline)return runPipeline(background,owner);
    const datasetRefresh=await reloadDataset(true).catch(error=>({ok:false,error:error?.message||String(error)}));
    if(!mountedRef.current||owner!==requestOwner.current)return {ok:false,superseded:true};
    const nextDatasetResult=extractInsightResultFromEnvelope(datasetRefresh);
    if(hasTerminalInsightDataset(datasetRefresh,nextDatasetResult)){
      if(hasRenderableInsightResult(nextDatasetResult))return {ok:true,source:'dataset',envelope:datasetRefresh};
      if(!hasRenderableInsightResult(latestPresentation.current?.result||resultToRender)){
        setResult(nextDatasetResult);setSource(datasetRefresh?.data?.source||datasetRefresh?.source||'unknown');
      }
      setLoading(false);
      const error='No renderable Insight clusters in current publication';
      if(hasRenderableInsightResult(latestPresentation.current?.result||resultToRender))setPipelineError(error+'; previous edition retained.');
      return {ok:false,source:'dataset',envelope:datasetRefresh,error};
    }
    const pipelineRefresh=await runPipeline(background,owner);
    return getRefreshOutcome([{status:'fulfilled',value:datasetRefresh},{status:'fulfilled',value:pipelineRefresh}]);
  },[beginRequest,reloadDataset,runPipeline,resultToRender,mountedRef]);

  // The saved usable result is independent of the current network/pipeline job.
  // Restore immediately, while the dataset refresh continues in the background.
  useEffect(()=>{
    if(cacheReadRef.current)return;
    cacheReadRef.current=true;
    const cached=readInsightCache();
    if(cached?.data){
      setResult(cached.data);setSource('cached');setLoading(false);
      setLocalPresentation({result:cached.data,source:'cached',snapshotTs:cached.data.sourceSnapshotTs,against:null});
    }
  },[]);

  useEffect(() => {
    if (bootstrapStartedRef.current) return;

    if (datasetLoading) {
      return;
    }

    bootstrapStartedRef.current = true;

    if (renderableDatasetResult) {
      setLoading(false);
      return;
    }

    if (hasCacheAcceptableInsightResult(result)) {
      // A completed dataset request is already the current refresh. Do not
      // automatically launch the same pipeline again merely to refresh cache.
      setLoading(false);
      return;
    }

    // The dataset loader already ran the same pipeline. Keep its raw evidence
    // and terminal empty/degraded outcome instead of automatically rerunning it.
    // Manual refresh and unavailable-result fallback remain available.
    if (hasTerminalInsightDataset(datasetEnvelope,datasetResult)) {
      setResult(datasetResult);
      setSource(datasetEnvelope?.data?.source || datasetEnvelope?.source || 'unknown');
      setLoading(false);
      return;
    }
    runPipeline(false);
  }, [datasetLoading, datasetResult, datasetEnvelope, renderableDatasetResult, result, runPipeline]);

  useEffect(() => {
    if(!renderableDatasetResult||localPresentation===datasetPresentation)return;
    if(selectInsightPresentation(datasetPresentation,localPresentation)!==datasetPresentation)return;
    setLocalPresentation(datasetPresentation);
    setResult(renderableDatasetResult);
    if(hasCacheAcceptableInsightResult(renderableDatasetResult))writeInsightCache(renderableDatasetResult);
    setSource(datasetPresentation.source);setLoading(false);
    setPendingResult(old=>old&&selectInsightPresentation(datasetPresentation,old)===old?old:null);
  },[datasetPresentation,renderableDatasetResult,localPresentation]);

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
        refresh(true);
      }

      hiddenAtRef.current = null;
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [refresh]);

  const acceptPending = useCallback(() => {
    if(pendingResult&&pendingResult.owner===requestOwner.current&&
      selectInsightPresentation(latestDataset.current,pendingResult)===pendingResult&&
      !(Number(latestPresentation.current?.snapshotTs)>0&&Number(pendingResult.snapshotTs)>0&&
        Number(pendingResult.snapshotTs)<Number(latestPresentation.current.snapshotTs))){
      commitLocal(pendingResult);
    }
    setPendingResult(null);
  },[pendingResult,commitLocal]);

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
    refreshWarning: hasResult ? pipelineError : null,
    result: resultToRender,
    pendingResult,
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
    rawStoryCount: hasResult ? 0 : (resultToRender?.storiesById?.size || 0),
    rawResult: hasResult ? null : resultToRender,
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
      ...(hasResult&&pipelineError?[pipelineError]:[]),
      ...(resultToRender?.retentionPruned?['Expired Insight coverage removed; ranking will update with the next edition.']:[]),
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
  restoreInsightCollections,
  normalizeInsightResult,
  readInsightCache,
  writeInsightCache,
  extractInsightResultFromEnvelope,
  getInsightResultParentCount,
  selectInsightPresentation,
  shouldRetainInsightResult,
  hasTerminalInsightDataset,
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
};
