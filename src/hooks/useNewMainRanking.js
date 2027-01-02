import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { newRankingPreference } from '../utils/newRankingPreference.js';
import { filterLatestStories } from '../viewModels/useMainTabViewModel.js';

/**
 * Puts the new ranking's lists in place of today's while the switch in Settings is on.
 * Off: `model` is the very object that came in, `control` is null, and no code of the new ranking is loaded.
 * Breaking news, Trending, the digest, travel and the quality grade always keep today's data.
 */
export function useNewMainRanking(main) {
  const on = useSyncExternalStore(newRankingPreference.subscribe, newRankingPreference.get, () => false);
  const [view, setView] = useState('new');
  const [result, setResult] = useState(null);
  const { datasetEnvelope, settings, loading } = main;

  useEffect(() => {
    if (!on || loading || !datasetEnvelope) return undefined;
    const request = new AbortController();
    import('../services/newMainRanking/load.js')
      .then(({ loadNewMainLists }) => loadNewMainLists({ settings, signal: request.signal }))
      .then(answer => { if (!request.signal.aborted) setResult(answer); })
      .catch(error => {
        if (request.signal.aborted) return;
        console.warn('[useNewMainRanking] today\'s ranking stays', error?.message || error);
        setResult({ failed: true });
      });
    return () => request.abort();
  }, [on, loading, datasetEnvelope, settings]);

  const personalOrder = settings?.customSortTopStories;
  const lists = on && view === 'new' ? result?.lists : null;
  const replaced = useMemo(() => lists && {
    latestStories: filterLatestStories(lists.topStories, personalOrder),
    world: lists.world || [],
    india: lists.india || [],
    regionalStories: { chennai: lists.chennai || [], local: lists.local || [] },
  }, [lists, personalOrder]);

  const state = result?.failed ? 'failed' : result?.lists ? 'ready' : 'working';
  const { withReports = null, related = null } = result || {};
  // The critique of a story works beside both rankings, and only while the switch is on.
  const critique = useMemo(() => ({ state, withReports, related }), [state, withReports, related]);

  if (!on) return { model: main, control: null, critique: null };
  return {
    model: replaced ? {
      ...main,
      latestStories: replaced.latestStories,
      newsData: { ...main.newsData, world: replaced.world, india: replaced.india },
      regionalStories: replaced.regionalStories,
    } : main,
    control: { view, setView, state },
    critique,
  };
}
