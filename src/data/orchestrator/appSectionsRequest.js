import {publicationFingerprint} from '../../utils/publicationEdition.js';
import {observeInsightRank} from '../../services/insightRankHistory.js';
import {beginOperation} from '../diagnosticsStore.js';
import {envelopeReceipt} from '../observability/envelopeReceipt.js';
import {linkResult} from '../observability/resultTrace.js';
import { getPreferredFetchMode } from '../../utils/fetchMode.js';
import { getSectionsDataSource } from '../../utils/sectionsDataSource.js';

// Main and Buzz use the same complete Sections acquisition. Buzz is a reader,
// not a second refresh owner. A hard refresh remains a distinct acquisition.
export const APP_SECTION_IDS = ['world', 'india', 'chennai', 'trichy', 'local',
  'social', 'entertainment', 'business', 'technology'];

const requests = new WeakMap();
const REUSE_MS = 60_000;
export const sectionAcquisitionVersion=()=>publicationFingerprint(['newsdata/sections_latest.json']);

export function loadAppSections(loader, { forceRefresh = false, hardRefresh = false,
  reader = false, preferenceKey = '', onSection } = {}) {
  const state = requests.get(loader);
  const version=sectionAcquisitionVersion();
  const samePreferences = state?.preferenceKey === preferenceKey && state?.version===version;
  if (samePreferences && state.pending && (!hardRefresh || state.hard)) {
    if(onSection){state.listeners.add(onSection);for(const summary of state.sections.values())try{onSection(summary);}catch{/* advisory reader */}}
    return state.pending;
  }
  if (samePreferences && reader && !forceRefresh && state.envelope?.ok &&
    Date.now() - state.finishedAt < REUSE_MS) return Promise.resolve(state.envelope);

  // A new incompatible acquisition owns publication; an older rank worker
  // must not consume CPU or publish after ownership has changed.
  if(state?.pending)state.controller?.abort();
  const controller=new AbortController();
  const next = { preferenceKey, version, hard: hardRefresh, pending: null, controller, listeners:new Set(onSection?[onSection]:[]),sections:new Map() };
  const publish=summary=>{
    if(controller.signal.aborted||requests.get(loader)!==next||version!==sectionAcquisitionVersion())return;
    next.sections.set(summary.section,summary);
    for(const listener of next.listeners)try{listener(summary);}catch{/* reader isolation */}
  };
  const finish=beginOperation({moduleId:'sections',operation:'shared-sections-acquisition',stage:'acquisition'});
  const pending = Promise.resolve().then(() => loader({
    sections: APP_SECTION_IDS,
    maxSections: APP_SECTION_IDS.length,
    frontPageLimit: 25,
    forceRefresh,
    signal: controller.signal,
    onSection: publish,
    ...(hardRefresh ? { hardRefresh: true } : {}),
  })).then(envelope => {
    // Only the completed, still-owned acquisition may record a real edition.
    if(requests.get(loader)===next&&!controller.signal.aborted&&version===sectionAcquisitionVersion()&&envelope?.ok&&envelope.data?.insightRankAuthority&&!envelope.data.rankingError&&!envelope.data.failedSections?.length){
      const authority=envelope.data.insightRankAuthority;
      try{const rankHistory=observeInsightRank({...authority,sourceSnapshotAt:envelope.fetchedAt??null});envelope={...envelope,data:{...envelope.data,insightRankAuthority:{...authority,rankHistory}}};}catch(error){console.warn('[Insight] ranking history unavailable',error?.message||error);}
    }
    next.envelope = envelope;
    next.finishedAt = Date.now();
    if(requests.get(loader)===next&&version===sectionAcquisitionVersion()){finish(envelopeReceipt(envelope));linkResult(envelope,finish);}
    else finish({outcome:'superseded',reasonCodes:['APP-10']});
    return envelope;
  }).catch(error=>{finish(requests.get(loader)===next?{outcome:'failed',usable:false,reasonCodes:['FEED-09']}:{outcome:'superseded',reasonCodes:['APP-10']});throw error;}).finally(() => { next.pending = null;next.listeners.clear();next.sections.clear(); });
  next.pending = pending;
  requests.set(loader, next);
  return pending;
}

export function sectionPreferenceKey(settings = {}) {
  const { sections, newsSources, sectionKeywords, feedBlockedKeywords, filteringMode,
    topWebsitesOnly, strictFreshness, hideOlderThanHours, freshnessLimitHours,
    rankingMode, storyDeduplication, categoryKeywords, ranking, rankingWeights, buzzRankingWeights,
    customFeeds, enableCache, usePrefetchedSections, entertainment } = settings;
  return JSON.stringify([getSectionsDataSource(), getPreferredFetchMode(), sections, newsSources, sectionKeywords, feedBlockedKeywords, filteringMode,
    topWebsitesOnly, strictFreshness, hideOlderThanHours, freshnessLimitHours,
    rankingMode, storyDeduplication, categoryKeywords, ranking, rankingWeights, buzzRankingWeights, customFeeds, enableCache, usePrefetchedSections, entertainment]);
}
