import {subscribePublicationPaths,publicationFingerprint} from '../../utils/publicationEdition.js';
import {publicationDependencies} from './publicationDependencies.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {storeStoryRegistry} from '../../services/insightStoryRegistry.js';
import { getDatasetLoader } from '../datasets/index.js';
import { recordDiagnostic, beginOperation } from '../diagnosticsStore.js';
import { envelopeReceipt } from '../observability/envelopeReceipt.js';
import {linkResult,resultTrace} from '../observability/resultTrace.js';
import { useMountedRef } from '../../hooks/useMountedRef.js';
import { getDatasetFetchMode, FETCH_MODES } from '../../utils/fetchMode.js';
import {
  buildDatasetCacheKey,
  mergeDatasetOptions,
  normalizeDatasetOptions,
} from './datasetPolicy.js';

const envelopeCache = new Map();
const cacheMetadata = new Map();
const inFlight = new Map();
const requestOwners = new Map();
const editionFlights=new Map();
const editionTails=new Map(),inFlightVersions=new Map(),inFlightForced=new Map();
let cacheGeneration=0;
const versionFor=datasetId=>publicationFingerprint(publicationDependencies[datasetId]||[]);
const fetchLifecycleByEnvelope = new WeakMap();

function makeFetchLifecycle(env, details) {
  return {
    ...(env.fetchLifecycle || fetchLifecycleByEnvelope.get(env) || {}),
    datasetId: details.datasetId,
    fetchMode: details.fetchMode,
    servedFrom: details.servedFrom,
    durationMs: Math.max(0, Date.now() - details.startedAt),
    force: details.normalizedOptions.forceRefresh,
    policy: details.normalizedOptions.policy,
    forceRefresh: details.normalizedOptions.forceRefresh,
    liveOnly: details.normalizedOptions.liveOnly,
    includeInsight: details.normalizedOptions.includeInsight,
    asOfDate: details.normalizedOptions.asOfDate,
    cacheKey: details.cacheKey,
  };
}

function decorateDatasetEnvelope(env, details) {
  if (!env || typeof env !== 'object') return env;
  const fetchLifecycle = makeFetchLifecycle(env, details);
  if (Object.isExtensible(env)) {
    env.fetchLifecycle = fetchLifecycle;
  } else {
    fetchLifecycleByEnvelope.set(env, fetchLifecycle);
  }
  return env;
}

function getFetchLifecycle(env) {
  return env?.fetchLifecycle || fetchLifecycleByEnvelope.get(env) || null;
}

function makeLifecycleDetails(params) {
  return {
    datasetId: params.datasetId,
    fetchMode: params.fetchMode,
    servedFrom: params.servedFrom,
    startedAt: params.startedAt,
    normalizedOptions: params.normalizedOptions,
    cacheKey: params.cacheKey,
  };
}

function cacheEnvelope(cacheKey, datasetId, envelope, normalizedOptions, publicationVersion) {
  envelopeCache.set(cacheKey, envelope);
  const now = Date.now();
  const ttl = datasetId === 'insight' ? 8 * 3_600_000 : ['sections', 'main'].includes(datasetId) ? 12 * 3_600_000 : 5 * 60_000;
  const timestamp = value => typeof value === 'number' ? value : Date.parse(value);
  const clocks = [envelope.fetchedAt, envelope.generatedAt, envelope.data?.raw?.fetcherInfo?.snapshotTs]
    .map(timestamp).filter(x => Number.isFinite(x) && x > 0);
  const candidates = [now + ttl, ...clocks.map(x => x + ttl)];
  const rows = envelope.data?.insight?.storiesById;
  const stories = rows instanceof Map ? [...rows.values()] : rows && typeof rows === 'object' ? Object.values(rows) : [];
  // Insight slot transitions invalidate a cached projection even within the TTL.
  for (const row of stories) {
    const publishedAt = timestamp(row?.publishedAt);
    if (!Number.isFinite(publishedAt) || publishedAt <= 0 || publishedAt > now) { candidates.push(now); continue; }
    const next = [4, 12, 24, 36, 48].map(h => publishedAt + h * 3_600_000).find(t => t > now);
    candidates.push(next ?? now);
  }
  cacheMetadata.set(cacheKey, { datasetId, cacheKey, options: normalizedOptions,
    expiresAt: Math.min(...candidates),publicationVersion });
}

function recordDatasetLoaded(datasetId, envelope) {
  recordDiagnostic({
    datasetId,
    severity: envelope.ok ? 'info' : 'warn',
    event: 'dataset_loaded',
    message: envelope.ok ? 'Dataset loaded' : (envelope.error || 'Dataset degraded'),
    details: {
      freshness: envelope.freshness,
      source: envelope.source,
      payloadHash: envelope.payloadHash,
      fetchLifecycle: getFetchLifecycle(envelope),
    },
  });
}

function createLoadContext(datasetId, options) {
  const fetchMode=getDatasetFetchMode(datasetId);
  const normalizedOptions = normalizeDatasetOptions(options, { liveMode: fetchMode===FETCH_MODES.LIVE });
  return {
    datasetId,
    startedAt: Date.now(),
    fetchMode,
    loader: getDatasetLoader(datasetId),
    normalizedOptions,
    cacheKey: buildDatasetCacheKey(datasetId, normalizedOptions),
    bypassCache: normalizedOptions.forceRefresh,
    publicationVersion:versionFor(datasetId),generation:cacheGeneration,
  };
}

function decorateFromContext(env, context, servedFrom) {
  return decorateDatasetEnvelope(env, makeLifecycleDetails({ ...context, servedFrom }));
}

function readCachedEnvelope(context) {
  if (context.bypassCache || !envelopeCache.has(context.cacheKey)) return null;
  const envelope = envelopeCache.get(context.cacheKey);
  const meta = cacheMetadata.get(context.cacheKey);
  if (!meta || meta.publicationVersion!==context.publicationVersion || Date.now() >= meta.expiresAt || !envelope?.ok || envelope.freshness !== 'fresh') {
    envelopeCache.delete(context.cacheKey);
    cacheMetadata.delete(context.cacheKey);
    return null;
  }
  return decorateFromContext(envelope, context, 'memory-cache');
}

function readInFlightEnvelope(context) {
  if (!inFlight.has(context.cacheKey) || inFlightVersions.get(context.cacheKey)!==context.publicationVersion || (context.bypassCache&&!inFlightForced.get(context.cacheKey))) return null;
  return inFlight.get(context.cacheKey).then(env => decorateFromContext(env, context, 'in-flight'));
}

function startLoaderRequest(context, previousInsight) {
  const owner = {};
  requestOwners.set(context.cacheKey, owner);
  // Forced refresh supersedes the cache and pending acquisition for this key.
  envelopeCache.delete(context.cacheKey);
  cacheMetadata.delete(context.cacheKey);
  const finish = beginOperation({moduleId:context.datasetId,operation:'dataset-load',stage:'acquisition'});
  let loaded;
  try { loaded = previousInsight?context.loader.load(context.normalizedOptions,{previousResult:previousInsight}):context.loader.load(context.normalizedOptions); }
  catch (error) { finish({outcome:'failed',usable:null,reasonCodes:['PROC-01']}); if(requestOwners.get(context.cacheKey)===owner)requestOwners.delete(context.cacheKey); throw error; }
  const promise = Promise.resolve(loaded)
    .then(env => {
      const servedFrom = context.bypassCache ? 'loader-force' : 'loader';
      const decorated = decorateFromContext(env, context, servedFrom);
      if (requestOwners.get(context.cacheKey) === owner && context.generation===cacheGeneration && context.publicationVersion===versionFor(context.datasetId)) {
        cacheEnvelope(context.cacheKey, context.datasetId, decorated, context.normalizedOptions,context.publicationVersion);
        if(context.datasetId==='insight')storeStoryRegistry(decorated.data?.insight?.storyRegistry);
        recordDatasetLoaded(context.datasetId, decorated);
        finish(envelopeReceipt(decorated,{servedFrom}));
        linkResult(decorated,finish);
      } else finish({outcome:'superseded',reasonCodes:['APP-10']});
      return decorated;
    })
    .catch(error=>{finish({outcome:requestOwners.get(context.cacheKey)===owner?'failed':'superseded',reasonCodes:[requestOwners.get(context.cacheKey)===owner?'FEED-09':'APP-10']});throw error;})
    .finally(() => {
      if (inFlight.get(context.cacheKey) === promise){inFlight.delete(context.cacheKey);inFlightVersions.delete(context.cacheKey);inFlightForced.delete(context.cacheKey);}
      if (requestOwners.get(context.cacheKey) === owner) requestOwners.delete(context.cacheKey);
    });

  inFlight.set(context.cacheKey, promise);inFlightVersions.set(context.cacheKey,context.publicationVersion);inFlightForced.set(context.cacheKey,context.bypassCache);
  return promise;
}

function getInitialEnvelope(datasetId, options) {
  const normalizedOptions = normalizeDatasetOptions(options, { liveMode: getDatasetFetchMode(datasetId)===FETCH_MODES.LIVE });
  const key = buildDatasetCacheKey(datasetId, normalizedOptions);
  const envelope = envelopeCache.get(key);
  const meta=cacheMetadata.get(key);
  return envelope?.ok && envelope.freshness === 'fresh' && meta?.publicationVersion===versionFor(datasetId) && Date.now() < (meta?.expiresAt || 0) ? envelope : null;
}

function useBaseLoadOptions(options) {
  const { forceRefresh, liveOnly, includeInsight, policy, asOfDate } = options;
  return useMemo(() => ({
    forceRefresh, liveOnly, includeInsight, policy, asOfDate,
  }), [forceRefresh, liveOnly, includeInsight, policy, asOfDate]);
}

export async function loadDataset(datasetId, options = {}) {
  const context = createLoadContext(datasetId, options);
  if (!context.loader?.load) throw new Error(`Unknown dataset: ${datasetId}`);

  // Capture immutable reusable features before expiry removes the envelope.
  // Expiry invalidates the presentation, not the original article features.
  const previousInsight=datasetId==='insight'?envelopeCache.get(context.cacheKey)?.data?.insight:undefined;
  const cached = readCachedEnvelope(context);
  if (cached) {
    const finish=beginOperation({moduleId:datasetId,operation:'cache-read',stage:'storage',...resultTrace(cached)});
    finish({...envelopeReceipt(cached,{servedFrom:'memory-cache'}),delivery:'cache'});
    return cached;
  }
  if(options?.publicationRevision){
    const key=context.cacheKey+'|'+context.publicationVersion;
    if(editionFlights.has(key))return editionFlights.get(key);
    const previous=editionTails.get(context.cacheKey)||inFlight.get(context.cacheKey);
    const task=Promise.resolve(previous).catch(()=>{}).then(()=>{
      if(context.generation!==cacheGeneration)throw Error('Publication request superseded');
      // A queued intermediate edition does not start a second stale acquisition.
      if(context.publicationVersion!==versionFor(datasetId))return loadDataset(datasetId,{...options,publicationRevision:undefined,forceRefresh:false});
      const reusable=inFlight.get(context.cacheKey);
      if(reusable&&inFlightVersions.get(context.cacheKey)===context.publicationVersion)return reusable;
      return startLoaderRequest(context,previousInsight);
    }).finally(()=>{if(editionFlights.get(key)===task)editionFlights.delete(key);if(editionTails.get(context.cacheKey)===task)editionTails.delete(context.cacheKey);});
    editionFlights.set(key,task);editionTails.set(context.cacheKey,task);return task;
  }
  const pending = readInFlightEnvelope(context);
  if(pending){
    return pending.then(env=>{const finish=beginOperation({moduleId:datasetId,operation:'join-acquisition',stage:'acquisition',...resultTrace(env)});finish({outcome:'skipped',payloadHash:env?.payloadHash});return env;});
  }
  return startLoaderRequest(context, previousInsight);
}

export function useDataset(datasetId, options = {}) {
  const { auto = true } = options;
  const mountedRef = useMountedRef();
  const reloadOwner = useRef(0);
  const baseLoadOptions = useBaseLoadOptions(options);
  const initialEnvelope = getInitialEnvelope(datasetId, baseLoadOptions);

  const [state, setState] = useState(() => ({
    envelope: initialEnvelope,
    loading: auto && !initialEnvelope,
    error: null,
  }));

  const reload = useCallback(async (reloadOptions = true) => {
    const generation = ++reloadOwner.current;
    if (mountedRef.current) setState(prev => ({ ...prev, loading: true, error: null }));

    try {
      const requestOptions = mergeDatasetOptions(baseLoadOptions, reloadOptions);
      const envelope = await loadDataset(datasetId, requestOptions);
      if (mountedRef.current && reloadOwner.current === generation) {
        setState({ envelope, loading: false, error: envelope.ok ? null : envelope.error });
      }
      return envelope;
    } catch (error) {
      const message = error?.message || String(error);
      if (mountedRef.current && reloadOwner.current === generation) setState(prev => ({ ...prev, loading: false, error: message }));
      throw error;
    }
  }, [baseLoadOptions, datasetId, mountedRef]);

  useEffect(() => {
    if (!auto) return;
    queueMicrotask(() => {
      reload(false).catch(() => {});
    });
  }, [auto, reload]);

  useEffect(()=>{
    if(!auto||!publicationDependencies[datasetId])return undefined;
    return subscribePublicationPaths(publicationDependencies[datasetId],event=>{void reload({forceRefresh:true,publicationRevision:event.revision}).catch(()=>{});});
  },[auto,datasetId,reload]);
  return { ...state, reload };
}

export function listDatasetCache() {
  return Array.from(envelopeCache.entries()).map(([cacheKey, envelope]) => ({
    ...(cacheMetadata.get(cacheKey) || { datasetId: cacheKey, cacheKey }),
    envelope,
  }));
}

export function __getDatasetCacheForTest() {
  return envelopeCache;
}

export function clearEnvelopeCache() {
  envelopeCache.clear();
  cacheMetadata.clear();
  inFlight.clear();
  requestOwners.clear();editionFlights.clear();editionTails.clear();inFlightVersions.clear();inFlightForced.clear();cacheGeneration++;
}

export function __clearDatasetCacheForTest() {
  clearEnvelopeCache();
}
