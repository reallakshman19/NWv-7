/** The one engine the page uses, and the hooks that read it. */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createRefreshEngine, createRequestQueue } from './engine.js';
import { PROVIDER_GAPS, describeItem } from './sourcePlan.js';

export const marketSEngine = createRefreshEngine({
  describeItem,
  queue: createRequestQueue({ gaps: PROVIDER_GAPS }),
  isVisible: () => document.visibilityState !== 'hidden',
  isOnline: () => navigator.onLine !== false,
});

/** Starts the engine while Market_S is open, and pauses it when the page is hidden. */
export function useMarketSEngine() {
  useEffect(() => {
    const wake = () => marketSEngine.wake();
    const cleared = event => { if (!event.detail?.target || event.detail.target === 'all') marketSEngine.clear(); };
    marketSEngine.start();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('newsapp:cache-cleared', cleared);
    return () => {
      marketSEngine.stop();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('pageshow', wake);
      window.removeEventListener('newsapp:cache-cleared', cleared);
    };
  }, []);
}

export const useEngineSnapshot = () => useSyncExternalStore(marketSEngine.subscribe, marketSEngine.getSnapshot);

/** Keeps the items fresh while the calling component is on screen, and returns a reader. */
export function useMarketItems(ids) {
  const key = ids.join('|');
  useEffect(() => marketSEngine.watch(key ? key.split('|') : []), [key]);
  const snapshot = useEngineSnapshot();
  return useMemo(() => id => snapshot.items[id] ?? marketSEngine.read(id), [snapshot]);
}
