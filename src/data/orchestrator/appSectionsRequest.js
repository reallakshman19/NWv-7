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

export function loadAppSections(loader, { forceRefresh = false, hardRefresh = false,
  reader = false, preferenceKey = '' } = {}) {
  const state = requests.get(loader);
  const samePreferences = state?.preferenceKey === preferenceKey;
  if (samePreferences && state.pending && (!hardRefresh || state.hard)) return state.pending;
  if (samePreferences && reader && !forceRefresh && state.envelope?.ok &&
    Date.now() - state.finishedAt < REUSE_MS) return Promise.resolve(state.envelope);

  // A new incompatible acquisition owns publication; an older rank worker
  // must not consume CPU or publish after ownership has changed.
  if(state?.pending)state.controller?.abort();
  const controller=new AbortController();
  const next = { preferenceKey, hard: hardRefresh, pending: null, controller };
  const finish=beginOperation({moduleId:'sections',operation:'shared-sections-acquisition',stage:'acquisition'});
  const pending = Promise.resolve().then(() => loader({
    sections: APP_SECTION_IDS,
    maxSections: APP_SECTION_IDS.length,
    frontPageLimit: 25,
    forceRefresh,
    signal: controller.signal,
    ...(hardRefresh ? { hardRefresh: true } : {}),
  })).then(envelope => {
    next.envelope = envelope;
    next.finishedAt = Date.now();
    if(requests.get(loader)===next){finish(envelopeReceipt(envelope));linkResult(envelope,finish);}
    else finish({outcome:'superseded',reasonCodes:['APP-10']});
    return envelope;
  }).catch(error=>{finish(requests.get(loader)===next?{outcome:'failed',usable:false,reasonCodes:['FEED-09']}:{outcome:'superseded',reasonCodes:['APP-10']});throw error;}).finally(() => { next.pending = null; });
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
