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

  const next = { preferenceKey, hard: hardRefresh, pending: null };
  const pending = Promise.resolve().then(() => loader({
    sections: APP_SECTION_IDS,
    maxSections: APP_SECTION_IDS.length,
    frontPageLimit: 25,
    forceRefresh,
    ...(hardRefresh ? { hardRefresh: true } : {}),
  })).then(envelope => {
    next.envelope = envelope;
    next.finishedAt = Date.now();
    return envelope;
  }).finally(() => { next.pending = null; });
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
