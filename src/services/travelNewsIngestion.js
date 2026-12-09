import {sharedPublicationUrl,newestPublication} from '../utils/sharedPublication.js';
import {
  getTravelLocationProfile,
  isTravelLocationProfile,
} from './travelLocationProfile.js';
import {
  rankStoriesForLocation,
  scoreStoryForLocation,
} from './storyLocationPriority.js';
import { filterFreshTravelStories, isFreshTravelPayload, TRAVEL_NEWS_RETENTION_HOURS } from './travelNewsFreshness.js';
import { dedupeTravelStories } from './travelStoryIdentity.js';

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeStoryId(story) {
  return String(story?.id || story?.url || story?.link || story?.title || story?.headline || '')
    .trim()
    .toLowerCase();
}

function normalizeTravelStory(story = {}, profile) {
  const title = story.title || story.headline || '';
  const url = story.url || story.link || story.guid || '';
  const source = story.source || story.sourceGroup || story.publisher || 'Travel local';

  return {
    ...story,
    id: story.id || url || title,
    title,
    headline: story.headline || title,
    url,
    link: story.link || url,
    source,
    sourceGroup: story.sourceGroup || source,
    section: story.section || 'travelLocal',
    category: story.category || 'Travel local',
    // Never manufacture event geography from a user preference or acquisition lane.
    ...(story.city ? { city: story.city } : {}),
    ...(story.country ? { country: story.country } : {}),
    locationKey: profile.key,
    _travelLocationKey: profile.key,
    _travelLocationScore: scoreStoryForLocation(story, profile),
  };
}

export function normalizeTravelNewsPayload(payload = {}, profileInput = null) {
  const profile = isTravelLocationProfile(profileInput)
    ? profileInput
    : getTravelLocationProfile(profileInput || {});

  const rawStories = [
    ...asArray(payload.stories),
    ...asArray(payload.items),
    ...asArray(payload.travelLocal),
    ...asArray(payload.news),
  ];

  const seen = new Set();
  const stories = [];

  for (const story of rawStories) {
    const normalized = normalizeTravelStory(story, profile);
    const key = normalizeStoryId(normalized);
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    stories.push(normalized);
  }

  return {
    schemaVersion: payload.schemaVersion || 1,
    type: 'travel-location-news-payload',
    locationKey: profile.key,
    display: profile.display,
    countryCode: profile.countryCode,
    countryLabel: profile.countryLabel,
    generatedAt: payload.generatedAt || payload.updatedAt || null,
    sourceMode: payload.sourceMode || 'runtime-json',
    sourceAuthority: payload.sourceAuthority || null,
    retentionHours: payload.retentionHours ?? null,
    retentionCutoffAt: payload.retentionCutoffAt || null,
    queryCount: payload.queryCount ?? null,
    successfulQueries: payload.successfulQueries ?? null,
    fetchErrors: Array.isArray(payload.fetchErrors) ? payload.fetchErrors : [],
    storyCount: payload.storyCount ?? stories.length,
    retainedFromPrevious: payload.retainedFromPrevious ?? 0,
    newlyObserved: payload.newlyObserved ?? 0,
    duplicatesRemoved: payload.duplicatesRemoved ?? 0,
    capEvictions: payload.capEvictions ?? 0,
    rejectedUndatedOrExpired: payload.rejectedUndatedOrExpired ?? 0,
    rejectedWrongCity: payload.rejectedWrongCity ?? 0,
    capPolicy: payload.capPolicy || null,
    stories,
  };
}

export function mergeTravelNewsIntoNewsData(newsData = {}, payload = {}, profileInput = null) {
  const profile = isTravelLocationProfile(profileInput)
    ? profileInput
    : getTravelLocationProfile(profileInput || (payload.locationKey
      ? { travelLocation: { city: payload.locationKey } } : {}));

  // A late response from another location must not enter this location's feed.
  if (payload.locationKey && payload.locationKey !== profile.key) return newsData;
  const normalizedPayload = normalizeTravelNewsPayload(payload, profile);
  const existingTravel = asArray(newsData.travelLocal);
  const merged = [...normalizedPayload.stories, ...existingTravel];

  const deduped = dedupeTravelStories(merged);

  const rankedTravel = rankStoriesForLocation({
    travelLocal: deduped,
  }, profile, {
    limit: 12,
    minScore: 18,
  });

  return {
    ...newsData,
    travelLocal: rankedTravel,
    travelLocationPayload: normalizedPayload,
  };
}

export async function fetchTravelNewsPayload({ basePath = './data', profile, signal, onlyCurrentPath = false } = {}) {
  const resolvedProfile = isTravelLocationProfile(profile)
    ? profile
    : getTravelLocationProfile(profile || {});

  // Without a dedicated city JSON, rank matching published articles instead;
  // never use a different city's cache as fallback.
  if (resolvedProfile.hasDedicatedLocalFeed === false) {
    return normalizeTravelNewsPayload({ stories: [], sourceMode: 'no-city-prefetch' }, resolvedProfile);
  }

  const paths = [
    `${basePath}/travel-local-${resolvedProfile.key}.json`,
    `${basePath}/travel-location-${resolvedProfile.key}.json`,
    `${basePath}/travel/${resolvedProfile.key}.json`,
  ];

  let staleOrWrongPayload = false;
  const read=async path=>{
    try {
      const response = await fetch(path, { cache: 'no-store', signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000),credentials:'omit',referrerPolicy:'no-referrer' });
      if (!response.ok) return null;

      const payload = await response.json();
      if (payload?.locationKey !== resolvedProfile.key ||
          payload?.schemaVersion !== 2 ||
          payload?.sourceMode !== 'github-rss-prefetch' ||
          payload?.sourceAuthority !== 'Google News RSS, publisher identified per story' ||
          payload?.retentionHours !== TRAVEL_NEWS_RETENTION_HOURS ||
          !Number.isInteger(payload?.successfulQueries) || payload.successfulQueries < 1 ||
          !Array.isArray(payload?.stories) || payload?.storyCount !== payload.stories.length ||
          !isFreshTravelPayload(payload)) {
        staleOrWrongPayload = true;
        return null;
      }
      const normalized = normalizeTravelNewsPayload(payload, resolvedProfile);
      return {
        ...normalized,
        // A fresh collector timestamp never makes an old story fresh.
        stories: filterFreshTravelStories(normalized.stories),
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      // The next documented location-specific path may still be available.
      return null;
    }
  };
  const remote=sharedPublicationUrl('data/travel-local-'+resolvedProfile.key+'.json');
  if(remote){
    const selected=await newestPublication([remote,paths[0]],read,value=>value.generatedAt,{signal});
    if(selected)return selected.value;
  }
  for(const path of remote?(onlyCurrentPath?[]:paths.slice(1)):(onlyCurrentPath?paths.slice(0,1):paths)){
    const value=await read(path);if(value)return value;
  }

  return normalizeTravelNewsPayload({
    stories: [],
    sourceMode: staleOrWrongPayload ? 'stale-json' : 'missing-json',
  }, resolvedProfile);
}
