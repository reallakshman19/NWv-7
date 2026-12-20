import { useCallback, useMemo, useRef, useState } from 'react';
import { useWeather } from '../context/WeatherContext';
import { useNews } from '../context/NewsContext';
import { useMarket } from '../context/MarketContext';
import { getTimeSinceRefresh, setLastRefresh } from '../utils/storage';
import { getCurrentSegment, getRecommendedToggles } from '../utils/timeSegment';
import {beginOperation} from '../data/diagnosticsStore.js';
import {refreshLaneReceipt,refreshAggregateReceipt} from '../data/observability/localOperations.js';

const REFRESH_SECTION_CONFIG = [
  { key: 'world', icon: '🌐', label: 'World News', desc: 'International headlines' },
  { key: 'india', icon: '🇮🇳', label: 'India News', desc: 'National news' },
  { key: 'chennai', icon: '🏛️', label: 'Chennai News', desc: 'Chennai city updates' },
  { key: 'trichy', icon: '🏛️', label: 'Trichy News', desc: 'Trichy local news' },
  { key: 'local', icon: '📍', label: 'Local (Muscat)', desc: 'Muscat & Oman news' },
  { key: 'social', icon: '👥', label: 'Social Trends', desc: 'Trending topics' },
  { key: 'weather', icon: '☁️', label: 'Weather', desc: 'Chennai, Trichy, Muscat' },
  { key: 'market', icon: '📈', label: 'Market', desc: 'Permitted currency references and saved fund NAVs' },
];

function getSelectedRefreshSections(refreshToggles) {
  return Object.keys(refreshToggles || {}).filter(key => refreshToggles[key]);
}

function makeToggleState(value) {
  return {
    world: value,
    india: value,
    chennai: value,
    trichy: value,
    local: value,
    social: value,
    weather: value,
    market: value,
  };
}

function getRefreshOutcome(tasks, results) {
  const lanes = Object.fromEntries(results.flatMap((result, index) => {
    const task = tasks[index];
    const value = result.value;
    return task.keys.map(key => {
      const state = result.status === 'rejected' ? 'unavailable'
        : task.news ? value?.data?.refreshStatus?.[key]?.state || 'unavailable'
          : value?.retained ? 'retained'
            : value?.skipped || (!value && key === 'market') ? 'unconfirmed'
              : value?.ok === true ? 'updated' : 'unavailable';
      return [key, state];
    });
  }));
  const successful = Object.keys(lanes).filter(key => ['updated', 'unchanged'].includes(lanes[key]));
  const failed = Object.keys(lanes).filter(key => !successful.includes(key));
  return { ok: successful.length > 0, degraded: successful.length > 0 && failed.length > 0,
    successful, failed, results, lanes };
}

function callRefresh(callback, ...args) {
  try {
    if (typeof callback !== 'function') {
      return Promise.reject(new Error('Refresh handler unavailable.'));
    }

    return Promise.resolve(callback(...args));
  } catch (error) {
    return Promise.reject(error);
  }
}

export function useRefreshPageViewModel() {
  const { refreshWeather } = useWeather();
  const { refreshNews } = useNews();
  const { refreshMarket:refreshPublication, refreshReferenceMarket } = useMarket();
  const refreshMarket=refreshReferenceMarket??refreshPublication;

  const [refreshToggles, setRefreshToggles] = useState(() => (
    getRecommendedToggles(getCurrentSegment())
  ));

  const [loading, setLoading] = useState(false);
  const [lastRefresh, setLastRefreshTime] = useState(() => getTimeSinceRefresh());
  const [lastError, setLastError] = useState(null);
  const [sectionResults, setSectionResults] = useState({});
  const refreshing = useRef(false);

  const recommended = useMemo(() => (
    getRecommendedToggles(getCurrentSegment())
  ), []);

  const sectionConfig = useMemo(() => REFRESH_SECTION_CONFIG, []);

  const selectedSections = useMemo(() => (
    getSelectedRefreshSections(refreshToggles)
  ), [refreshToggles]);

  const selectedCount = selectedSections.length;

  const currentSegment = useMemo(() => (
    getCurrentSegment()
  ), []);

  const updateSectionToggle = useCallback((key, value) => {
    setRefreshToggles(prev => ({
      ...prev,
      [key]: value,
    }));
  }, []);

  const toggleAll = useCallback((value) => {
    setRefreshToggles(makeToggleState(value));
  }, []);

  const refreshSelectedSections = useCallback(async () => {
    const sectionsToRefresh = getSelectedRefreshSections(refreshToggles);
    if (refreshing.current || !sectionsToRefresh.length) return null;
    refreshing.current = true;
    const finish=beginOperation({moduleId:'refresh',operation:'manual-refresh',stage:'acquisition'});
    setLoading(true);
    setLastError(null);
    setSectionResults({});

    const newsSections = sectionsToRefresh.filter(key => !['weather', 'market'].includes(key));
    const tasks = [
      ...(sectionsToRefresh.includes('weather') ? [{ keys: ['weather'], request: callRefresh(refreshWeather, true) }] : []),
      ...(sectionsToRefresh.includes('market') ? [{ keys: ['market'], request: callRefresh(refreshMarket) }] : []),
      ...(newsSections.length ? [{ keys: newsSections, news: true, request: callRefresh(
        refreshNews, newsSections, { hard: true, force: true, reason: 'refresh-page' },
      ) }] : []),
    ];
    try {
      const results = await Promise.allSettled(tasks.map(task => task.request));
      const outcome = getRefreshOutcome(tasks, results);
      for(const [key,state] of Object.entries(outcome.lanes)){
        const lane=beginOperation({moduleId:'refresh',operation:'refresh-lane',scopeId:REFRESH_SECTION_CONFIG.some(c=>c.key===key)?key:'other',stage:'acquisition',traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId});
        lane(refreshLaneReceipt(state));
      }
      finish(refreshAggregateReceipt(outcome.lanes));
      outcome.successful.forEach(section => setLastRefresh(section));
      if (outcome.successful.length) setLastRefreshTime(getTimeSinceRefresh());
      setSectionResults(outcome.lanes);
      if (outcome.failed.length) setLastError('Some feeds did not confirm an update. See the results below.');
      return outcome;
    } catch(error){finish({outcome:'failed',reasonCodes:['APP-07']});throw error;} finally {
      refreshing.current = false;
      setLoading(false);
    }
  }, [refreshMarket, refreshNews, refreshToggles, refreshWeather]);

  return {
    refreshToggles,
    loading,
    lastRefresh,
    lastError,
    sectionResults,
    recommended,
    sectionConfig,
    selectedCount,
    currentSegment,
    updateSectionToggle,
    toggleAll,
    refreshSelectedSections,
  };
}

export const __refreshPageViewModelInternalsForTest = {
  REFRESH_SECTION_CONFIG,
  getSelectedRefreshSections,
  makeToggleState,
  getRefreshOutcome,
  callRefresh,
};
