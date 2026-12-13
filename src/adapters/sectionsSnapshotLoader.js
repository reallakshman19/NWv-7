import {readFreshnessPreference} from '../utils/freshnessPreferences.js';
import {needsLivePublication,overdueSectionTargets} from '../services/freshnessSelection.js';
import {mergePublisherCoverage} from '../services/livePublisherCoverage.js';
import {recoverSectionEdition} from '../services/sectionEditionRecovery.js';
import {currentPublicationEdition,publicationFingerprint} from '../utils/publicationEdition.js';
import {sharedPublicationBase,sharedPublicationUrl,newestPublication} from '../utils/sharedPublication.js';
import { publicationUrls } from '../utils/publicationUrls.js';
import {
  getCloudflareSectionsPreviewUrl,
  getSectionsDataSource,
  getSectionsDataSourceRuntimeStatus,
  publishSectionsDataSourceStatus,
  SECTIONS_DATA_SOURCES,
} from '../utils/sectionsDataSource.js';
import { classifySectionsSnapshotAuthority } from './sectionsSnapshotAuthority.js';
import {rememberSectionPublication} from './sectionsReadingFallback.js';

const SECTION_SNAPSHOT_PATH = '/newsdata/sections_latest.json';
const SECTION_SNAPSHOT_TTL_MS = 10 * 60 * 1000;
const PREVIEW_SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

// This is a per-provider deadline, not a shared budget. A slow Worker
// must not consume the time available to the independent fallback.
export const SECTION_SNAPSHOT_FOREGROUND_BUDGET_MS = 7000;
const CLOUDFLARE_BUDGET_MS = 5000;
const GITHUB_PAGES_HEDGE_MS = 1250;
export const SECTION_SNAPSHOT_RETRY_BACKOFF_MS = Object.freeze([250, 500]);

let memorySnapshot = null;
// Transport failure invalidates the fetch cache, not the last accepted producer
// revision. Source selection owns its independent revision history.
const acceptedBySource = new Map();
let activeSnapshotLoad = null;
let activeSnapshotController = null;
let activeSnapshotSource = null;
let cacheGeneration = 0;
let activeSnapshotHard = false;
let activePublicationVersion='';
const sectionPublicationVersion=()=>publicationFingerprint([SECTION_SNAPSHOT_PATH.replace(/^\/+/, '')]);
let refreshSerial = 0;

export function isSupportedSectionsSnapshot(snapshot) {
  const schema = Number(snapshot?.schemaVersion || 0);
  return schema === 1 || schema === 2;
}

function getGithubSnapshotUrl({ pages = false } = {}) {
  const urls = publicationUrls(SECTION_SNAPSHOT_PATH);
  return pages ? urls.at(-1) : urls[0];
}

function isUsablePreviewSnapshot(snapshot) {
  return classifySectionsSnapshotAuthority(snapshot).valid;
}

function checkSnapshotAuthority(snapshot, provider) {
  const quality = classifySectionsSnapshotAuthority(snapshot);
  if (quality.valid) return quality;
  const error = new Error(provider + ' sections snapshot invalid: ' + quality.reason);
  error.code = provider === 'Cloudflare' ? 'preview_snapshot_unusable' : 'github_snapshot_unusable';
  error.validationReason = quality.reason;
  throw error;
}

function withRuntimeSource(snapshot, requested, effective, fallbackReason = null, fallbackDetail = null) {
  const independent = [SECTIONS_DATA_SOURCES.FRESHNESS_HYBRID, SECTIONS_DATA_SOURCES.FRESHNESS_LIVE].includes(requested);
  const runtimeDataSource = { requested, effective, fallback: independent ? Boolean(fallbackReason) : requested !== effective, fallbackReason };
  if (fallbackDetail) runtimeDataSource.fallbackDetail = fallbackDetail;
  return { ...snapshot, runtimeDataSource };
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function getRemainingBudgetMs(startedAt, budgetMs) {
  return Math.max(0, Number(budgetMs || 0) - (Date.now() - startedAt));
}

export function makeBudgetError(startedAt, budgetMs) {
  const elapsedMs = Date.now() - startedAt;
  const error = new Error(`sections snapshot budget exceeded after ${elapsedMs}ms`);
  error.code = 'snapshot-budget-exceeded';
  error.elapsedMs = elapsedMs;
  error.budgetMs = budgetMs;
  return error;
}

export function makeBudgetExit(error) {
  if (error?.code !== 'snapshot-budget-exceeded') return null;
  return {
    fallbackReason: 'snapshot-budget-exceeded',
    snapshotBudgetExceeded: true,
    snapshotElapsedMs: Number(error.elapsedMs || 0),
    snapshotBudgetMs: Number(error.budgetMs || 0),
  };
}

async function fetchWithBudget(url, remainingMs, {
  bypassCache = true, startedAt = Date.now(), budgetMs = remainingMs, signal,
} = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(makeBudgetError(startedAt, budgetMs));
    }, remainingMs);
  });
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, {
          cache: bypassCache ? 'no-store' : 'default',
          signal: controller.signal,
          headers: bypassCache && !/^https?:\/\//i.test(url) ? {
            'cache-control': 'no-cache',
            pragma: 'no-cache',
          } : undefined,
        });
        if (!response.ok) throw new Error(`sections snapshot fetch failed: HTTP ${response.status}`);
        return response.json();
      })(),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

async function requestSnapshotUrl(url, budgetMs, options = {}, startedAt = Date.now()) {
  let snapshot;
  let lastError;
  for (let attempt = 0; attempt <= SECTION_SNAPSHOT_RETRY_BACKOFF_MS.length; attempt += 1) {
    options.signal?.throwIfAborted();
    const remainingMs = getRemainingBudgetMs(startedAt, budgetMs);
    if (remainingMs <= 0) throw makeBudgetError(startedAt, budgetMs);
    try {
      snapshot = await fetchWithBudget(url, remainingMs, { ...options, startedAt, budgetMs });
      break;
    } catch (error) {
      options.signal?.throwIfAborted();
      lastError = error?.name === 'AbortError'
        ? makeBudgetError(startedAt, budgetMs)
        : error;
      const retryMs = SECTION_SNAPSHOT_RETRY_BACKOFF_MS[attempt] || 0;
      const waitMs = Math.min(retryMs, getRemainingBudgetMs(startedAt, budgetMs));
      if (attempt < SECTION_SNAPSHOT_RETRY_BACKOFF_MS.length && waitMs > 0) await sleep(waitMs);
    }
  }
  if (!snapshot) throw lastError || new Error('sections snapshot fetch failed');
  if (!isSupportedSectionsSnapshot(snapshot)) {
    throw new Error(`unsupported sections snapshot schema: ${snapshot?.schemaVersion}`);
  }
  return snapshot;
}

function addRefreshToken(url, token) {
  if (!token) return url;
  return url + (url.includes('?') ? '&' : '?') + 'nw_refresh=' + token;
}

async function requestGithubSnapshot(budgetMs, token, onCandidate, signal) {
  const raw = getGithubSnapshotUrl();
  const pages = getGithubSnapshotUrl({ pages: true });
  const controller = new AbortController();
  const abort=()=>controller.abort(signal?.reason);
  if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
  const release=()=>{signal?.removeEventListener('abort',abort);controller.abort();};
  const read = async url => {
    const snapshot = await requestSnapshotUrl(addRefreshToken(url, token), budgetMs, { signal: controller.signal });
    checkSnapshotAuthority(snapshot, 'GitHub');
    const base=sharedPublicationBase(),edition=currentPublicationEdition(base);
    const pinned=edition&&base&&url.startsWith(new URL('edition/'+edition.revision+'/',base).href);
    return {...snapshot,deliveryEvidence:{deliveredAt:Date.now(),editionCommittedAt:pinned?edition.committedAt:null}};
  };
  if (raw === pages) {try{return await read(raw);}finally{release();}}
  if(sharedPublicationUrl(SECTION_SNAPSHOT_PATH)){
    try{
      const result=await newestPublication([raw,pages],read,value=>value.fetchedAt,{
        signal:controller.signal,
        onCandidate: candidate=>{
          onCandidate?.({...candidate.value,publicationRoute:candidate.url===raw?'shared':'bundled'});
        },
      });
      if(!result)throw Error('Shared and local Sections publications unavailable');
      return {...result.value,publicationRoute:result.url===raw?'shared':'bundled'};
    }finally{release();}
  }
  // The independently configured publication may be newer than the bundled copy. Give it a head start, but don't
  // make the browser wait another timeout to try its same-origin copy.
  let startPages;
  let timer;
  const secondary = new Promise((resolve, reject) => {
    startPages = () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      read(pages).then(resolve, reject);
    };
    timer = setTimeout(startPages, Math.min(GITHUB_PAGES_HEDGE_MS, budgetMs));
  });
  const primary = read(raw);
  primary.catch(startPages);
  try {
    return await Promise.any([primary, secondary]);
  } catch (error) {
    throw error.errors?.[0] || error;
  } finally {
    clearTimeout(timer);
    release();
  }
}

async function requestSectionsSnapshot(budgetMs, requestedSource = getSectionsDataSource(), token = '', onCandidate, signal) {
  signal?.throwIfAborted();
  let cloudflareFailure;
  if ([SECTIONS_DATA_SOURCES.FRESHNESS_HYBRID, SECTIONS_DATA_SOURCES.FRESHNESS_LIVE].includes(requestedSource)) {
    const policy = readFreshnessPreference();
    let primary, alternative, primaryError, relayError, relayCoverage;
    const readPrimary = async () => {
      try {
        primary = withRuntimeSource(await requestGithubSnapshot(budgetMs, token, onCandidate, signal), requestedSource, SECTIONS_DATA_SOURCES.GITHUB);
        onCandidate?.(primary);
      } catch (error) { primaryError = error; }
    };
    const readRelay = async (targets=null) => {
      if (!policy.relay) { relayError = Error('stateless_live_relay_not_configured'); return; }
      try {
        const endpoint=new URL(policy.relay);
        if(targets?.length)endpoint.searchParams.set('sections',targets.join(','));
        const snapshot = policy.relayKind==='stream'
          ? await (await import('../services/browserLiveFeedClient.js')).loadStreamingSections(policy.relay,policy.liveBudgetMs||Math.min(CLOUDFLARE_BUDGET_MS,budgetMs),targets,signal)
          : await requestSnapshotUrl(addRefreshToken(endpoint.href, token), policy.liveBudgetMs||Math.min(CLOUDFLARE_BUDGET_MS, budgetMs),{signal});
        // Even an unusable envelope can report genuine failed acquisition attempts.
        if(isSupportedSectionsSnapshot(snapshot))relayCoverage=snapshot.publisherCoverage;
        checkSnapshotAuthority(snapshot, 'Cloudflare');
        alternative = withRuntimeSource({...snapshot,provisional:true,deliveryEvidence:{deliveredAt:Date.now(),editionCommittedAt:null}}, requestedSource, 'stateless_live');
      } catch (error) { relayError = error; }
    };
    if (requestedSource === SECTIONS_DATA_SOURCES.FRESHNESS_LIVE) await Promise.all([readPrimary(),readRelay()]);
    else {
      await readPrimary();
      // Recovered session lanes retain their own clocks until Git catches up.
      const prior=acceptedBySource.get(requestedSource)?.snapshot;
      if(primary&&prior?.provisional){
        const liveLanes=Object.keys(prior.sections||{}).filter(lane=>prior.sectionOrigins?.[lane]?.effective==='stateless_live'||(!prior.sectionOrigins&&prior.runtimeDataSource?.effective==='stateless_live'));
        primary=recoverSectionEdition(primary,{...prior,sections:Object.fromEntries(liveLanes.map(lane=>[lane,prior.sections[lane]]))});
      }
      signal?.throwIfAborted();
      const targets=overdueSectionTargets(primary,policy);
      if(targets===null||targets.length)await readRelay(targets);
    }
    signal?.throwIfAborted();
    let best = recoverSectionEdition(primary, alternative);
    if(best&&relayCoverage)best={...best,publisherCoverage:mergePublisherCoverage(best.publisherCoverage,relayCoverage)};
    if (!best) throw primaryError || relayError || Error('No publication available');
    if (primary && best.sections === primary.sections && needsLivePublication(primary, policy)) {
      return {...best,runtimeDataSource:{...best.runtimeDataSource,fallback:true,fallbackReason:relayError?.message || 'live_publication_not_newer'}};
    }
    return best;
  }
  if (requestedSource === SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW) {
    const previewUrl = getCloudflareSectionsPreviewUrl();
    if (previewUrl) {
      try {
        const previewSnapshot = await requestSnapshotUrl(
          addRefreshToken(previewUrl, token),
          Math.min(CLOUDFLARE_BUDGET_MS, budgetMs),{signal},
        );
        checkSnapshotAuthority(previewSnapshot, 'Cloudflare');
        return withRuntimeSource(previewSnapshot, requestedSource, SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW);
      } catch (error) {
        cloudflareFailure = error;
      }
    } else {
      cloudflareFailure = Object.assign(new Error('Cloudflare is not configured'), { code: 'preview_not_configured' });
    }
  }

  signal?.throwIfAborted();
  const reason = cloudflareFailure?.code || cloudflareFailure?.message || null;
  const detail = cloudflareFailure?.validationReason || null;
  try {
    const githubSnapshot = await requestGithubSnapshot(budgetMs, token, onCandidate, signal);
    return withRuntimeSource(githubSnapshot, requestedSource, SECTIONS_DATA_SOURCES.GITHUB, reason, detail);
  } catch (error) {
    if (reason) {
      error.primaryFailure = reason;
      error.primaryFailureDetail = detail;
    }
    throw error;
  }
}

function completeSnapshotLoad(shared, snapshot, generation, requestedSource) {
  // A superseded load may resolve, but must never overwrite authority status.
  if (generation === cacheGeneration && activeSnapshotLoad === shared) {
    const now = Date.now();
    const accepted = acceptedBySource.get(requestedSource);
    const independent=[SECTIONS_DATA_SOURCES.FRESHNESS_HYBRID,SECTIONS_DATA_SOURCES.FRESHNESS_LIVE].includes(requestedSource);
    // A later-arriving Git envelope can contain older lanes. Keep only newer,
    // still-eligible provisional lanes until the producer catches up.
    if(independent&&accepted?.snapshot?.provisional&&snapshot!==accepted.snapshot){
      const prior=accepted.snapshot;
      const provisionalLanes=Object.keys(prior.sections||{}).filter(lane=>['stateless_live','stateless_mixed'].includes(prior.sectionOrigins?.[lane]?.effective||prior.runtimeDataSource?.effective));
      const priorLive={...prior,sections:Object.fromEntries(provisionalLanes.map(lane=>[lane,prior.sections[lane]]))};
      snapshot=recoverSectionEdition(snapshot,priorLive,now);
    }
    if(independent&&accepted?.snapshot?.publisherCoverage){
      snapshot={...snapshot,publisherCoverage:mergePublisherCoverage(accepted.snapshot.publisherCoverage,snapshot.publisherCoverage)};
    }
    const older = accepted && Number(accepted.snapshot.fetchedAt)>Number(snapshot.fetchedAt) && classifySectionsSnapshotAuthority(accepted.snapshot,now).valid;
    if(older){
      // A successful HTTP read of older bytes is not a fresh publication.
      snapshot={...accepted.snapshot,publisherCoverage:mergePublisherCoverage(accepted.snapshot.publisherCoverage,snapshot.publisherCoverage),publicationRoute:'retained',runtimeDataSource:{...accepted.snapshot.runtimeDataSource,fallbackReason:'older_publication_ignored'}};
      acceptedBySource.set(requestedSource,{snapshot,acceptedAt:accepted.acceptedAt});
    }else acceptedBySource.set(requestedSource,{snapshot,acceptedAt:now});
    memorySnapshot = { loadedAt: now, requestedSource, snapshot,publicationVersion:activePublicationVersion };
    rememberSectionPublication(snapshot);
    publishSectionsDataSourceStatus({
      ...snapshot.runtimeDataSource,
      failed: false,
      successfulAt: older ? accepted.acceptedAt : now,
      lastSuccessfulAt: older ? accepted.acceptedAt : now,
      lastSuccessfulEffective: snapshot.runtimeDataSource?.effective || null,
    });
    activeSnapshotLoad = null;
    activeSnapshotController = null;
    activeSnapshotSource = null;
    activeSnapshotHard = false;
  }
  return snapshot;
}

function failSnapshotLoad(shared, error, generation) {
  if (generation === cacheGeneration && activeSnapshotLoad === shared) {
    const previous = getSectionsDataSourceRuntimeStatus();
    publishSectionsDataSourceStatus({
      requested: activeSnapshotSource,
      effective: 'unavailable',
      fallback: false,
      failed: true,
      failureAt: Date.now(),
      fallbackReason: error?.code || error?.message || 'all_sources_unavailable',
      failureDetail: error?.validationReason || null,
      primaryFailure: error?.primaryFailure || null,
      primaryFailureDetail: error?.primaryFailureDetail || null,
      lastSuccessfulAt: previous?.lastSuccessfulAt || previous?.successfulAt || null,
      lastSuccessfulEffective: previous?.lastSuccessfulEffective || (previous?.failed ? null : previous?.effective) || null,
    });
    memorySnapshot = null;
    activeSnapshotController = null;
    activeSnapshotLoad = null;
    activeSnapshotSource = null;
    activeSnapshotHard = false;
  }
  throw error;
}

function startSnapshotLoad(budgetMs, requestedSource, hard) {
  const generation = cacheGeneration;
  // Supersession, not subscriber departure, owns cancellation of shared I/O.
  activeSnapshotController?.abort();
  const owner=new AbortController();
  activeSnapshotController=owner;
  let shared;
  const token = hard ? `${Date.now()}-${++refreshSerial}` : '';
  shared = requestSectionsSnapshot(budgetMs, requestedSource, token, snapshot=>{
    // Cold Home lanes subscribe to this existing reading-only publication
    // store; a healthy response can render before a slow peer settles.
    // Superseded requests cannot mutate the visible reading revision.
    if(generation===cacheGeneration&&activeSnapshotLoad===shared&&Number(snapshot.fetchedAt)>=Number(acceptedBySource.get(requestedSource)?.snapshot?.fetchedAt||0))rememberSectionPublication(snapshot);
  },owner.signal).then(
    snapshot => completeSnapshotLoad(shared, snapshot, generation, requestedSource),
    error => failSnapshotLoad(shared, error, generation),
  );
  activeSnapshotLoad = shared;
  activeSnapshotSource = requestedSource;
  activeSnapshotHard = hard;activePublicationVersion=sectionPublicationVersion();
  return shared;
}

function getFreshMemorySnapshot(force, requestedSource = getSectionsDataSource()) {
  if (force || !memorySnapshot) return null;
  if (memorySnapshot.requestedSource !== requestedSource || memorySnapshot.publicationVersion!==sectionPublicationVersion()) return null;
  const ageMs = Date.now() - memorySnapshot.loadedAt;
  const preference = readFreshnessPreference();
  const ttl = preference.mode === 'hybrid' && preference.minutes ? Math.min(SECTION_SNAPSHOT_TTL_MS,preference.minutes*60000) : SECTION_SNAPSHOT_TTL_MS;
  if (ageMs < 0 || ageMs >= ttl ||
      getSectionsDataSourceRuntimeStatus()?.failed ||
      !classifySectionsSnapshotAuthority(memorySnapshot.snapshot).valid) return null;
  return memorySnapshot.snapshot;
}

// A subscriber can abandon a shared authority read without cancelling
// another reader's request or publishing a false provider outage.
export function awaitSnapshotSubscriber(promise,signal){
  if(!signal)return promise;
  if(signal.aborted)return Promise.reject(signal.reason);
  return new Promise((resolve,reject)=>{
    const abort=()=>{signal.removeEventListener('abort',abort);reject(signal.reason);};
    signal.addEventListener('abort',abort,{once:true});
    promise.then(value=>{signal.removeEventListener('abort',abort);if(!signal.aborted)resolve(value);},error=>{signal.removeEventListener('abort',abort);if(!signal.aborted)reject(error);});
  });
}
export function loadSectionsSnapshot({
  force = false,
  hard = false,
  budgetMs = SECTION_SNAPSHOT_FOREGROUND_BUDGET_MS,
  signal,
} = {}) {
  if(signal?.aborted)return Promise.reject(signal.reason);
  const requestedSource = getSectionsDataSource();
  // Both routine and forced network requests already use no-store; only
  // an explicit hard refresh needs a different in-flight cache identity.
  if (activeSnapshotLoad && activeSnapshotSource === requestedSource && activePublicationVersion===sectionPublicationVersion()
      && (!hard || activeSnapshotHard)) return awaitSnapshotSubscriber(activeSnapshotLoad,signal);
  const cached = getFreshMemorySnapshot(force || hard, requestedSource);
  if (cached) return Promise.resolve(cached);
  return awaitSnapshotSubscriber(startSnapshotLoad(budgetMs, requestedSource, hard),signal);
}

export function clearSectionsSnapshotLoadCache() {
  cacheGeneration += 1;
  activeSnapshotController?.abort();activeSnapshotController=null;
  acceptedBySource.clear();
  memorySnapshot = null;
  activeSnapshotLoad = null;
  activeSnapshotSource = null;
  activeSnapshotHard = false;
}

export const __sectionsSnapshotLoaderInternalsForTest = {
  getFreshMemorySnapshot,
  isUsablePreviewSnapshot,
  requestSnapshotUrl,
  requestSectionsSnapshot,
};
