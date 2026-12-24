/* eslint-disable */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useNews } from '../context/NewsContext';
import { useSettings } from '../context/SettingsContext';
import { useDataset } from '../data/orchestrator/useDataset.js';
import { distinctBuzzArticles as uniqueByStory } from '../services/buzzArticleDedupe.js';
import { isHubCategoryOff, normalizeHubSettings } from '../config/hubCategories.js';
import { useTamilNews } from '../hooks/useTamilNews.js';
import { classifyEntertainment, entertainmentTerms } from '../services/hub/hubClassifier.js';
import { HUB_LANES, buildHubFeed, placeHubStories } from '../services/hub/hubFeed.js';
import { DEFAULT_SETTINGS } from '../utils/storage.js';

export const BUZZ_PAGE_CACHE_KEY = 'buzz_page_cache';
const BUZZ_CACHE_NEXT_KEY = 'nw_buzz_hub_cache_v1';
// Buzz cache validity is determined by each source-dated story, not the savedAt age.

export const BUZZ_REQUIRED_SECTIONS = [
  'entertainment',
  'social',
  'technology',
  'local',
  'world',
  'india',
  'chennai',
  'trichy',
  'sports',
  'business',
];
// Dedicated Hub desks have no Sections lane, so NewsContext never fetches them.
const HUB_DATA_LANES = HUB_LANES;
// The page cache is a cold-start aid written twice (new and legacy key), so it
// keeps the newest stories per lane and drops alternative-image evidence.
const CACHE_PER_LANE = 40;

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

function getPublishedAtMs(value) {
  if (value == null) return 0;

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 10_000_000_000 ? value * 1000 : value;
  }

  const numeric = Number(value);

  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric < 10_000_000_000 ? numeric * 1000 : numeric;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getStoryTimeMs(story) {
  return getPublishedAtMs(story?.publishedAt || story?.timestamp || story?.date || story?.pubDate);
}

// Rendering is the final admission boundary: cache and dataset adapters may
// contain older rows. Neither a recent publication nor a future retention
// deadline can override a publisher's explicit expiry or withdrawal.
function isBuzzStoryStillActionable(story, now = Date.now()) {
  if (story?.suppressionReason || story?.withdrawnAt ||
      ['withdrawn', 'retracted', 'removed', 'cancelled', 'canceled']
        .includes(String(story?.status || '').toLowerCase())) return false;
  // Check both common publisher spellings. Neither an empty expiryAt nor
  // a later second deadline can mask an earlier expiresAt withdrawal.
  for (const declaredExpiry of [story?.expiryAt, story?.expiresAt]) {
    if (declaredExpiry == null || declaredExpiry === '') continue;
    const expiryMs = getPublishedAtMs(declaredExpiry);
    if (!expiryMs || expiryMs <= now) return false;
  }
  return true;
}

function filterOldNews(newsArray, freshnessLimitHours = 72) {
  const limitMs = Math.min(168, Math.max(1, Number(freshnessLimitHours) || 72)) * 3600000;
  const now = Date.now();

  // The Rolling Buzz store owns its vetted displayUntil clock. Avoid applying
  // a separate 72h UI freshness filter that makes 7d-eligible stories vanish.
  // The original publication timestamp is never refreshed or relabelled.
  return asArray(newsArray).filter(item => {
    const publishedAtMs = getStoryTimeMs(item);
    if (!publishedAtMs || publishedAtMs > now + 5 * 60_000) return false;
    if (!isBuzzStoryStillActionable(item, now)) return false;
    if (item?._buzzRetained) {
      const displayUntil = getPublishedAtMs(item?.retention?.displayUntil);
      const upperHours = item?.buzzSection === 'social' ? 72 : 168;
      return displayUntil > now && now - publishedAtMs <= upperHours * 3600000;
    }
    return now - publishedAtMs < limitMs;
  });
}

function sortNewestFirst(stories) {
  return [...asArray(stories)].sort((a, b) => getStoryTimeMs(b) - getStoryTimeMs(a));
}

function hasBuzzLiveData(newsData) {
  const safeNewsData = asRecord(newsData);

  return HUB_DATA_LANES.some(section => (
    asArray(safeNewsData[section]).length > 0
  ));
}

function isCacheStoryUnexpired(story, freshnessLimitHours = 72, now = Date.now()) {
  const published = getStoryTimeMs(story);
  if (!published || published > now + 5 * 60_000) return false;
  if (!isBuzzStoryStillActionable(story, now)) return false;
  const configuredHours = Math.min(168, Math.max(1, Number(freshnessLimitHours) || 72));
  const sourceDeadline = story?._buzzRetained
    ? getPublishedAtMs(story?.retention?.displayUntil)
    : published + configuredHours * 3600000;
  return Boolean(sourceDeadline > now);
}

function mergeBuzzCachedStories(incoming = [], cached = [], freshnessLimitHours = 72, now = Date.now()) {
  const eligible = [...asArray(incoming), ...asArray(cached)].filter(
    item => isCacheStoryUnexpired(item, freshnessLimitHours, now)
  );
  // Prefer the independently qualified rolling story over an unverified live
  // copy with the same source identity, without discarding distinct articles.
  return uniqueByStory([
    ...eligible.filter(item => item?._buzzRetained),
    ...eligible.filter(item => !item?._buzzRetained),
  ]);
}

function normalizeBuzzCachePayload(parsed, freshnessLimitHours = 72, now = Date.now()) {
  if (!parsed || typeof parsed !== 'object') return null;
  const savedAt = Number(parsed.savedAt || parsed.timestamp || 0);
  const raw = asRecord(parsed.newsData || parsed.data);
  if (!savedAt || Object.keys(raw).length === 0) return null;

  const data = {};
  HUB_DATA_LANES.forEach(section => {
    data[section] = mergeBuzzCachedStories([], raw[section], freshnessLimitHours, now);
  });
  if (!hasBuzzLiveData(data)) return null;

  return { savedAt, timestamp: savedAt, data, newsData: data };
}

function safeReadBuzzCache(freshnessLimitHours = 72) {
  try {
    if (typeof window === 'undefined') return null;
    const storage = window.localStorage;
    if (!storage || typeof storage.getItem !== 'function') return null;
    for (const key of [BUZZ_CACHE_NEXT_KEY, BUZZ_PAGE_CACHE_KEY]) {
      const raw = storage.getItem(key);
      if (!raw) continue;
      try {
        const cache = normalizeBuzzCachePayload(JSON.parse(raw), freshnessLimitHours);
        if (cache) return cache;
      } catch {
        // A malformed newer cache must not block the usable legacy cache.
      }
    }
    return null;
  } catch {
    return null;
  }
}

function compactForCache({ imageObservations: _observations, imageAlternatives: _alternatives, ...story }) {
  return story.summary?.length > 280 ? { ...story, summary: story.summary.slice(0, 280) } : story;
}

function safeWriteBuzzCache(newsData, freshnessLimitHours = 72) {
  try {
    if (typeof window === 'undefined') return false;
    const storage = window.localStorage;
    if (!storage || typeof storage.setItem !== 'function') return false;
    const existing = safeReadBuzzCache(freshnessLimitHours);
    const previous = asRecord(existing?.data || existing?.newsData);
    const data = {};
    HUB_DATA_LANES.forEach(section => {
      data[section] = sortNewestFirst(mergeBuzzCachedStories(
        newsData?.[section], previous[section], freshnessLimitHours
      )).slice(0, CACHE_PER_LANE).map(compactForCache);
    });
    const savedAt = Date.now();
    storage.setItem(BUZZ_PAGE_CACHE_KEY, JSON.stringify({ timestamp: savedAt, data }));
    storage.setItem(BUZZ_CACHE_NEXT_KEY, JSON.stringify({ savedAt, newsData: data }));
    return true;
  } catch {
    return false;
  }
}

const LEGACY_TERMS = DEFAULT_SETTINGS.buzzRegionKeywords;

function classifyEntertainmentRegion(story, settings = null) {
  return classifyEntertainment(story, entertainmentTerms(settings, LEGACY_TERMS));
}

/** Expiry, withdrawal and age checks, applied to every lane before sorting. */
function admitHubLanes(newsData, freshnessLimitHours = 72) {
  const lanes = asRecord(newsData);
  return Object.fromEntries(HUB_DATA_LANES.map(lane => [lane, filterOldNews(lanes[lane], freshnessLimitHours)]));
}

function placedIn(newsData, freshnessLimitHours, settings, accept) {
  return sortNewestFirst(placeHubStories(admitHubLanes(newsData, freshnessLimitHours), { settings, legacyTerms: LEGACY_TERMS })
    .filter(accept).map(story => ({ ...story, region: story.hubSub || story.region })));
}
const projectEntertainmentStories = (newsData, freshnessLimitHours = 72, settings = null) =>
  placedIn(newsData, freshnessLimitHours, settings, story => story.hubCategory === 'entertainment');
const distributeSocialTrends = (newsData, settings = {}, freshnessLimitHours = 72) =>
  placedIn(newsData, freshnessLimitHours, settings, story => story.hubCategory === 'social');
// Technology and AI are separate homes; a story is never listed in both.
const projectTechnologyStories = (newsData, freshnessLimitHours = 72) =>
  placedIn(newsData, freshnessLimitHours, null, story => story.hubCategory === 'technology');
const projectAiInnovationStories = (newsData, freshnessLimitHours = 72) =>
  placedIn(newsData, freshnessLimitHours, null, story => story.hubCategory === 'ai');

function getFreshnessLimitHours(settings) {
  const value =
    settings?.freshnessLimitHours ??
    settings?.buzz?.freshnessLimitHours ??
    settings?.display?.freshnessLimitHours ??
    settings?.news?.freshnessLimitHours ??
    72;

  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 72;
}

/** Stories shown per category on the overview, from the section count setting. */
function getOverviewCount(settings, id) {
  const count = Number(settings?.sections?.[id === 'ai' ? 'technology' : id]?.count);
  return Number.isFinite(count) && count > 0 ? Math.max(3, Math.min(8, count)) : 5;
}

function flattenBucketMap(bucketMap = {}) {
  return Object.values(asRecord(bucketMap)).flatMap(items => asArray(items));
}

function projectBuzzDatasetToNewsData(buzzData = {}) {
  const data = asRecord(buzzData);
  const sourceSections = asRecord(data.sourceSections);
  const technology = uniqueByStory([
    ...asArray(data.techCards),
    ...asArray(data.aiCards),
    ...asArray(sourceSections.technology),
  ]);

  return {
    entertainment: uniqueByStory([
      ...flattenBucketMap(data.entertainment),
      ...asArray(sourceSections.entertainment),
    ]),
    social: uniqueByStory([
      ...flattenBucketMap(data.socialTrends),
      ...asArray(sourceSections.social),
    ]),
    technology,
    ...Object.fromEntries(HUB_DATA_LANES.filter(lane => !['entertainment', 'social', 'technology'].includes(lane))
      .map(lane => [lane, asArray(sourceSections[lane])])),
  };
}

function mergeBuzzDisplayData(primaryData = {}, fallbackData = {}) {
  const primary = asRecord(primaryData);
  const fallback = asRecord(fallbackData);
  const merged = { ...primary };

  HUB_DATA_LANES.forEach(section => {
    if (asArray(merged[section]).length === 0 && asArray(fallback[section]).length > 0) {
      merged[section] = fallback[section];
    }
  });

  return merged;
}

function combineBuzzSectionItems(primaryItems, cachedItems, fallbackItems) {
  // The rolling snapshot carries expiry/source evidence that raw NewsContext
  // items may lack, so prefer the retained copy when source identities overlap.
  return uniqueByStory([
    ...asArray(fallbackItems).filter(item => item?._buzzRetained),
    ...asArray(primaryItems),
    ...asArray(fallbackItems),
    ...asArray(cachedItems),
  ]);
}

// Mixed context/cache/dataset content is renderable, but a dataset receipt
// alone cannot prove the age or validation of the entire visible projection.
function makeBuzzDisplayEnvelope(envelope, displayData, hasDisplayContent, hasMixedInputs) {
  if (!hasDisplayContent) return envelope || null;
  const proven = !hasMixedInputs && envelope?.ok === true && envelope.freshness && envelope.freshness !== 'empty';
  return {
    ...(envelope || {}),
    ...(!proven ? {source:'unknown',freshness:'unknown',producerTimestamp:null,fetchedAt:null,generatedAt:null,
      validation:{passed:null,warnings:['Mixed or unverified visible-content provenance']},slo:{passed:null,score:null},fallbackUsed:false} : {}),
    ok: true,
    error: null,
    data: displayData,
  };
}

export function useTechSocialPageViewModel() {
  const {
    newsData: contextNews,
    refreshNews,
    loading: contextLoading,
  } = useNews();

  const { settings, updateSettings } = useSettings();
  const wantsTamil = !isHubCategoryOff(normalizeHubSettings(settings?.hub), 'tamil-news', settings?.language);
  const { stories: tamilNews, reload: reloadTamilNews } = useTamilNews(wantsTamil);
  const newsData = useMemo(() => (tamilNews.length ? { ...asRecord(contextNews), 'tamil-news': tamilNews } : contextNews), [contextNews, tamilNews]);
  const {
    envelope: buzzEnvelope,
    loading: buzzDatasetLoading,
    reload: reloadBuzzDataset,
  } = useDataset('buzz');

  const [searchParams, setSearchParams] = useSearchParams();
  const [cachedData, setCachedData] = useState(null);
  const [loadingPhase, setLoadingPhase] = useState(0);
  const [showBackToTop, setShowBackToTop] = useState(false);

  const freshnessLimitHours = useMemo(() => (
    getFreshnessLimitHours(settings)
  ), [settings]);

  useEffect(() => {
    const cached = safeReadBuzzCache(freshnessLimitHours);
    setCachedData(cached);
    if (cached) setLoadingPhase(1);
  }, [freshnessLimitHours]);

  // NewsContext owns its own boot, settings and resume polling. Subscribing
  // here is sufficient: loadSection for each absent lane used to trigger a
  // full-context fetch on every new envelope, including valid sparse feeds.

  const hasLiveData = useMemo(() => (
    hasBuzzLiveData(newsData)
  ), [newsData]);

  useEffect(() => {
    const fallback = projectBuzzDatasetToNewsData(buzzEnvelope?.data);
    const incoming = {};
    HUB_DATA_LANES.forEach(section => {
      incoming[section] = combineBuzzSectionItems(
        newsData?.[section], [], fallback[section]
      );
    });
    if (hasBuzzLiveData(incoming)) {
      setLoadingPhase(3);
      if (safeWriteBuzzCache(incoming, freshnessLimitHours)) {
        setCachedData(safeReadBuzzCache(freshnessLimitHours));
      }
    }
  }, [newsData, buzzEnvelope, freshnessLimitHours]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 400);
    };

    window.addEventListener('scroll', handleScroll);
    handleScroll();

    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const displayData = useMemo(() => {
    const primary = asRecord(newsData);
    const cached = asRecord(cachedData?.data || cachedData?.newsData);
    const fallback = projectBuzzDatasetToNewsData(buzzEnvelope?.data);

    const merged = {};
    HUB_DATA_LANES.forEach(section => {
      const primaryItems = asArray(primary[section]);
      const cachedItems = asArray(cached[section]);
      const fallbackItems = asArray(fallback[section]);

      // Do not replace a whole section when live data is nonempty: merge
      // publisher-dated rolling survivors with fresh articles.
      merged[section] = combineBuzzSectionItems(primaryItems, cachedItems, fallbackItems);
    });

    return merged;
  }, [buzzEnvelope, cachedData, newsData]);

  // One pass decides each story's home, groups its reports and ranks it.
  const feed = useMemo(() => buildHubFeed(admitHubLanes(displayData, freshnessLimitHours),
    { settings, legacyTerms: LEGACY_TERMS }), [displayData, freshnessLimitHours, settings]);

  // The choice lives in the address, so Back, reload and shared links work.
  const requested = searchParams.get('c');
  const activeCategory = feed.visible.find(row => row.id === requested) || null;
  const activeSub = activeCategory?.subs.find(row => row.id === searchParams.get('s') && !row.off)?.id || null;
  const selectCategory = useCallback((category, sub = null) => {
    setSearchParams(category ? { c: category, ...(sub ? { s: sub } : {}) } : {});
  }, [setSearchParams]);

  const hubSettings = useMemo(() => normalizeHubSettings(settings?.hub), [settings?.hub]);
  const updateHubSettings = useCallback(change => (
    updateSettings?.({ ...settings, hub: normalizeHubSettings({ ...hubSettings, ...change }) })
  ), [hubSettings, settings, updateSettings]);
  const overviewCount = useCallback(id => getOverviewCount(settings, id), [settings]);

  // The boundary is fed the dataset envelope, but the page renders a merge of
  // NewsContext, cache and dataset, so any visible content counts as ready. A
  // reader who switched everything off still needs the page to switch it back.
  const hasDisplayContent = feed.categories.some(row => row.stories.length > 0);

  const boundaryEnvelope = useMemo(() => {
    const hasMixedInputs = HUB_DATA_LANES.some(section =>
      asArray(newsData?.[section]).length || asArray((cachedData?.data || cachedData?.newsData)?.[section]).length);
    return makeBuzzDisplayEnvelope(buzzEnvelope,displayData,hasDisplayContent,hasMixedInputs);
  }, [buzzEnvelope, displayData, hasDisplayContent, newsData, cachedData]);

  const handleRefresh = useCallback(async () => {
    setLoadingPhase(3);
    // Claim the canonical refresh first; Buzz then joins that request
    // while independently reading its retained stories.
    const sections = Promise.resolve().then(() =>
      refreshNews?.(BUZZ_REQUIRED_SECTIONS, { force: true, reason: 'buzz-manual-refresh' }));
    const results = await Promise.allSettled([
      sections,
      Promise.resolve().then(() => reloadBuzzDataset?.(true)),
      reloadTamilNews(),
    ]);
    return results[0].value ?? results[1].value ?? null;
  }, [refreshNews, reloadBuzzDataset, reloadTamilNews]);

  const scrollToTop = useCallback(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  return {
    feed,
    activeCategory,
    activeSub,
    selectCategory,
    overviewCount,
    hubSettings,
    updateHubSettings,
    language: settings?.language || 'en',

    contextLoading,
    buzzDatasetLoading,
    loadingPhase,
    hasLiveData,
    cachedAt: cachedData?.timestamp || cachedData?.savedAt || null,

    displayData,
    // DataStateBoundary wiring — use the synthesized envelope so the page renders
    // whenever display content exists (dataset, NewsContext, or cache).
    envelope: boundaryEnvelope,
    hasDisplayContent,
    error: boundaryEnvelope?.error || null,

    navSections: feed.visible.map(row => ({ id: `hub-${row.id}`, icon: row.icon, label: row.label })),
    showBackToTop,
    scrollToTop,
    handleRefresh,
  };
}

export const __techSocialPageViewModelInternalsForTest = {
  BUZZ_PAGE_CACHE_KEY,
  BUZZ_REQUIRED_SECTIONS,
  asArray,
  asRecord,
  getPublishedAtMs,
  filterOldNews,
  isBuzzStoryStillActionable,
  sortNewestFirst,
  uniqueByStory,
  hasBuzzLiveData,
  normalizeBuzzCachePayload,
  isCacheStoryUnexpired,
  mergeBuzzCachedStories,
  safeReadBuzzCache,
  safeWriteBuzzCache,
  classifyEntertainmentRegion,
  projectEntertainmentStories,
  distributeSocialTrends,
  projectTechnologyStories,
  projectAiInnovationStories,
  getFreshnessLimitHours,
  getOverviewCount,
  compactForCache,
  flattenBucketMap,
  projectBuzzDatasetToNewsData,
  mergeBuzzDisplayData,
  combineBuzzSectionItems,
  makeBuzzDisplayEnvelope,
};
