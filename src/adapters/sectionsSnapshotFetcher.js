import {
  clearSectionsSnapshotLoadCache,
  getRemainingBudgetMs,
  isSupportedSectionsSnapshot,
  loadSectionsSnapshot,
  makeBudgetError,
  makeBudgetExit,
  SECTION_SNAPSHOT_FOREGROUND_BUDGET_MS,
  SECTION_SNAPSHOT_RETRY_BACKOFF_MS,
} from './sectionsSnapshotLoader.js';
import {sectionFreshnessClocks} from '../services/sectionFreshnessClocks.js';
import { isAuthorityStoryUsable, AUTHORITY_FUTURE_SKEW_MS, isSectionPublicationCurrent, sectionPublicationTime } from './sectionsSnapshotAuthority.js';
import { removeRegionalSectionOverlap } from '../services/regionalSectionPolicy.js';

export {
  loadSectionsSnapshot,
  SECTION_SNAPSHOT_FOREGROUND_BUDGET_MS,
  SECTION_SNAPSHOT_RETRY_BACKOFF_MS,
};

export const SECTION_SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const SECTION_ITEM_MAX_AGE_MS = 36 * 60 * 60 * 1000;
export const TOP_STORIES_ITEM_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const TOP_STORIES_WARN_AGE_MS = 6 * 60 * 60 * 1000;

const SECTION_ALIASES = {
  chennai: 'tn',
  tamilnadu: 'tn',
  tamilNadu: 'tn',
  social: 'technology',
  buzz: 'technology',
  top: 'topStories',
  topstories: 'topStories',
  topStories: 'topStories',
  local: 'muscat',
  oman: 'muscat',
};

const LOW_CONFIDENCE_TIMESTAMP_SOURCES = new Set([
  'missing',
  'invalid',
  'fetch_time_fallback',
  'unknown',
]);

const snapshotBudgetExitBySection = new Map();

function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

function safeText(value, fallback = '') {
  const text = String(value || '').trim();
  return text || fallback;
}

function hash(value) {
  const text = String(value || '');
  let h = 0;
  for (let index = 0; index < text.length; index += 1) {
    h = (h << 5) - h + text.charCodeAt(index);
    h |= 0;
  }
  return String(h);
}

function normalizeSectionKey(section) {
  const key = String(section || '').trim();
  return SECTION_ALIASES[key] || SECTION_ALIASES[key.toLowerCase()] || key;
}

function sectionSnapshotAgeMs(snapshot) {
  return Math.max(0, Date.now() - Number(snapshot?.fetchedAt || 0));
}

function isSectionsSnapshotFresh(snapshot, maxAgeMs = SECTION_SNAPSHOT_MAX_AGE_MS, now = Date.now()) {
  if (!isSupportedSectionsSnapshot(snapshot)) return false;
  const fetchedAt = Number(snapshot?.fetchedAt || 0);
  if (!Number.isFinite(fetchedAt) || fetchedAt <= 0) return false;
  return fetchedAt <= now + AUTHORITY_FUTURE_SKEW_MS && now - fetchedAt <= maxAgeMs;
}

function itemTimestampMs(item) {
  const raw = Number(item?.publishedAt || item?.pubDate || item?.date || 0);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return raw < 10_000_000_000 ? raw * 1000 : raw;
}

function isLowConfidenceTimestamp(item) {
  const explicitConfidence = String(item?.timestampConfidence || '').toLowerCase();
  if (explicitConfidence === 'low') return true;
  const source = String(item?.publishedAtSource || item?.timestampSource || '').toLowerCase();
  if (LOW_CONFIDENCE_TIMESTAMP_SOURCES.has(source)) return true;
  return itemTimestampMs(item) <= 0;
}

function isFreshSectionItem(item, sourceSection = '', now = Date.now()) {
  return isAuthorityStoryUsable(item, sourceSection, now);
}

function recordSnapshotBudgetExit(section, error) {
  const budgetExit = makeBudgetExit(error);
  if (!budgetExit) return;
  snapshotBudgetExitBySection.set(String(section || ''), budgetExit);
  snapshotBudgetExitBySection.set(normalizeSectionKey(section), budgetExit);
}

export function normalizePrefetchedSectionItem(item, requestedSection, sourceSection, publicationAt, readingOnly) {
  const title = safeText(item.title || item.headline, 'Untitled');
  const description = safeText(item.description || item.summary, '');
  const url = safeText(item.url || item.link || item.guid, '');
  const source = safeText(item.source || item.sourceGroup, 'Unknown');
  const publishedAt = itemTimestampMs(item);
  return {
    ...item,
    id: safeText(item.id || hash(url || title)),
    title,
    headline: title,
    description,
    summary: description,
    link: url,
    url,
    source,
    sourceGroup: safeText(item.sourceGroup || source, source),
    publishedAt,
    fetchedAt: Number(item.fetchedAt || publicationAt),
    sectionsPublicationAt: publicationAt,
    sectionsReadingOnly: readingOnly === true,
    time: publishedAt ? new Date(publishedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Unknown',
    section: requestedSection,
    sourceSection,
    impactScore: Number(item.impactScore || 0),
    imageUrl: item.imageUrl || item.image || null,
    _prefetchedSection: true,
  };
}

export function getSectionsSnapshotRuntimeSummary(snapshot, lane) {
  const sections = snapshot?.sections && typeof snapshot.sections === 'object' ? snapshot.sections : {};
  const origin=lane?snapshot?.sectionOrigins?.[lane]:null;
  const laneAt=origin?.fetchedAt;
  return {
    schemaVersion: Number(snapshot?.schemaVersion || 0),
    supported: isSupportedSectionsSnapshot(snapshot),
    fetchedAt: Number(laneAt ?? snapshot?.fetchedAt ?? 0),
    ageMs: origin?Math.max(0,Date.now()-laneAt):sectionSnapshotAgeMs(snapshot),
    stale: origin?!isSectionPublicationCurrent(snapshot,lane):!isSectionsSnapshotFresh(snapshot),
    contentHash: origin?origin.contentHash:snapshot?.contentHash || '',
    sectionCount: Object.keys(sections).length,
    totalStories: Object.values(sections).reduce((sum, items) => sum + safeArray(items).length, 0),
    hasSectionQuality: Boolean(snapshot?.sectionQuality),
    sectionQuality: snapshot?.sectionQuality || null,
    dataSource: origin?{...snapshot.runtimeDataSource,effective:origin.effective}:snapshot?.runtimeDataSource || {
      requested: 'github_static',
      effective: snapshot?.preview?.dataSource === 'cloudflare_d1'
        ? 'cloudflare_preview'
        : 'github_static',
      fallback: false,
      fallbackReason: null,
    },
    preview: origin?(origin.epochId?{epochId:origin.epochId}:null):snapshot?.preview || null,
    ...(lane?{publicationClocks:sectionFreshnessClocks(snapshot,lane)}:{}),
    mixedPublication:Boolean(snapshot?.sectionOrigins),
    ...(lane&&snapshot?.publisherCoverage?{publisherCoverage:Object.fromEntries(Object.entries(snapshot.publisherCoverage).filter(([,row])=>row.section===lane))}:{}),
  };
}

export function selectPrefetchedSectionItems(snapshot, section, limit = 10, now = Date.now()) {
  const fetchedAt = Number(snapshot?.fetchedAt || 0);
  const hasSections = snapshot?.sections && typeof snapshot.sections === 'object'
    && !Array.isArray(snapshot.sections);
  const invalidReason = !isSupportedSectionsSnapshot(snapshot) ? 'unsupported_snapshot_schema'
    : !hasSections ? 'snapshot_invalid_sections'
    : !Number.isFinite(fetchedAt) || fetchedAt <= 0 ? 'snapshot_missing_timestamp'
    : fetchedAt > now + AUTHORITY_FUTURE_SKEW_MS ? 'snapshot_future_timestamp'
    : now - fetchedAt > SECTION_ITEM_MAX_AGE_MS ? 'snapshot_outside_retained_window'
    : null;
  if (invalidReason) {
    return {
      items: [],
      sourceSection: normalizeSectionKey(section),
      quality: null,
      summary: getSectionsSnapshotRuntimeSummary(snapshot),
      stale: true,
      staleReason: invalidReason,
    };
  }
  const requestedSection = String(section || '');
  const sourceSection = normalizeSectionKey(section);
  const oppositeSection = sourceSection === 'india' ? 'tn' : 'india';
  const sectionItems = removeRegionalSectionOverlap(
    safeArray(snapshot.sections[sourceSection]), sourceSection, safeArray(snapshot.sections[oppositeSection]),
  );
  const snapshotStale = !isSectionsSnapshotFresh(snapshot, SECTION_SNAPSHOT_MAX_AGE_MS, now) || !isSectionPublicationCurrent(snapshot, sourceSection, now);
  const laneRetained = snapshot?.sectionPublication?.[sourceSection]?.status === 'retained';
  const lowConfidenceTimestampCount = sectionItems.filter(isLowConfidenceTimestamp).length;
  const freshSectionItems = sectionItems.filter(item => isFreshSectionItem(item, sourceSection, now));
  const staleReason = snapshotStale
    ? (sourceSection === 'topStories' ? 'top_stories_snapshot_stale' : 'sections_snapshot_stale')
    : sectionItems.length > 0 && freshSectionItems.length === 0
      ? 'section_items_stale'
      : laneRetained ? 'section_retained'
      : lowConfidenceTimestampCount > 0 && sourceSection === 'topStories'
        ? 'top_stories_low_confidence_timestamps'
        : null;
  if (sourceSection === 'topStories' && snapshotStale) {
    return {
      items: [],
      sourceSection,
      quality: snapshot?.sectionQuality?.[sourceSection] || null,
      summary: getSectionsSnapshotRuntimeSummary(snapshot,sourceSection),
      stale: true,
      staleReason,
      blockedBySnapshotStaleness: true,
      staleItemCount: sectionItems.length,
      lowConfidenceTimestampCount,
      itemMaxAgeMs: TOP_STORIES_ITEM_MAX_AGE_MS,
    };
  }
  // Do not reintroduce invalid or expired rows through a stale fallback.
  const items = freshSectionItems
    .map(item => normalizePrefetchedSectionItem(item, requestedSection, sourceSection, sectionPublicationTime(snapshot,sourceSection), snapshotStale || laneRetained))
    .sort((a, b) => Number(b.publishedAt || 0) - Number(a.publishedAt || 0))
    .slice(0, Math.max(0, Number(limit || 0)));
  return {
    items,
    sourceSection,
    quality: snapshot?.sectionQuality?.[sourceSection] || null,
    summary: getSectionsSnapshotRuntimeSummary(snapshot,sourceSection),
    stale: Boolean(staleReason),
    staleReason,
    staleFallback: (snapshotStale || laneRetained) && items.length > 0,
    staleItemCount: Math.max(0, sectionItems.length - freshSectionItems.length),
    lowConfidenceTimestampCount,
    itemMaxAgeMs: sourceSection === 'topStories' ? TOP_STORIES_ITEM_MAX_AGE_MS : SECTION_ITEM_MAX_AGE_MS,
  };
}

export async function fetchPrefetchedSectionNews(section, limit = 10, options = {}) {
  try {
    const snapshot = await loadSectionsSnapshot(options);
    return selectPrefetchedSectionItems(snapshot, section, limit);
  } catch (error) {
    recordSnapshotBudgetExit(section, error);
    throw error;
  }
}

export function consumeSectionsSnapshotBudgetExit(section) {
  const keys = [String(section || ''), normalizeSectionKey(section)];
  const budgetExit = keys.map(key => snapshotBudgetExitBySection.get(key)).find(Boolean) || null;
  keys.forEach(key => snapshotBudgetExitBySection.delete(key));
  return budgetExit;
}

export function clearSectionsSnapshotCache() {
  clearSectionsSnapshotLoadCache();
  snapshotBudgetExitBySection.clear();
}

export const __sectionsSnapshotInternalsForTest = {
  isSectionsSnapshotFresh,
  isFreshSectionItem,
  isLowConfidenceTimestamp,
  itemTimestampMs,
  getRemainingBudgetMs,
  makeBudgetError,
  makeBudgetExit,
};

export default fetchPrefetchedSectionNews;
