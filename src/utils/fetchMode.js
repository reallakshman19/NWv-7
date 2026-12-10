import {
  getSectionsDataSource,
  getSectionsDataSourceRuntimeStatus,
  SECTIONS_DATA_SOURCES,
  SECTIONS_DATA_SOURCE_STATUS_EVENT,
} from './sectionsDataSource.js';

const STORAGE_KEY = 'nw_fetch_mode';

export const FETCH_MODES = Object.freeze({
  HYBRID: 'hybrid',
  LIVE: 'live',
});

export function getPreferredFetchMode() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === FETCH_MODES.LIVE ? FETCH_MODES.LIVE : FETCH_MODES.HYBRID;
  } catch {
    return FETCH_MODES.HYBRID;
  }
}

// Treat fallback as a session condition, not a change to the user's
// saved mode. The next successful Worker read automatically restores Hybrid.
export function isCloudflareSectionsUnavailable() {
  const status = getSectionsDataSourceRuntimeStatus();
  return getSectionsDataSource() === SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW
    && status?.requested === SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW
    && Boolean(status.failed || status.fallback);
}

export function getFetchMode() {
  return isCloudflareSectionsUnavailable() ? FETCH_MODES.LIVE : getPreferredFetchMode();
}

// Insight has its own snapshot-first acquisition and recovery chain. A
// Sections-provider outage must not invalidate its healthy snapshot/cache.
export function getDatasetFetchMode(datasetId) {
  return datasetId === 'insight' ? getPreferredFetchMode() : getFetchMode();
}

export function subscribeFetchMode(onChange) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(SECTIONS_DATA_SOURCE_STATUS_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function setFetchMode(mode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode === FETCH_MODES.LIVE ? FETCH_MODES.LIVE : FETCH_MODES.HYBRID);
    return true;
  } catch {
    return false;
  }
}

export function isLiveMode() {
  return getFetchMode() === FETCH_MODES.LIVE;
}
