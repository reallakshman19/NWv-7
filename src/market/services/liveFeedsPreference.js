/**
 * Persisted single-toggle preference for optional third-party market embeds,
 * plus reactive DOM theme tracking (`light` | `dark`) so embeds harmonize with NewsnWeather.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { safeGetJson, safeSetJson } from '../../data/safeStorage.js';

export const LIVE_FEEDS_PREF_KEY = 'newsapp.market.live-embeds.v1';

const listeners = new Set();

function readStoredPreference() {
  const val = safeGetJson(LIVE_FEEDS_PREF_KEY, null);
  return val === true;
}

let sessionOverride = false;
let currentSnapshot = typeof window === 'undefined' ? false : readStoredPreference();

function notify() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Listener errors should not break other subscribers
    }
  }
}

export const liveFeedsStore = {
  getSnapshot() {
    if (typeof window !== 'undefined' && !sessionOverride) {
      const stored = readStoredPreference();
      if (stored !== currentSnapshot) currentSnapshot = stored;
    }
    return currentSnapshot;
  },
  subscribe(listener) {
    listeners.add(listener);
    if (typeof window !== 'undefined') {
      const onStorage = (event) => {
        if (event.key === LIVE_FEEDS_PREF_KEY || event.key === null) {
          if (sessionOverride) return;
          currentSnapshot = readStoredPreference();
          notify();
        }
      };
      window.addEventListener('storage', onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', onStorage);
      };
    }
    return () => listeners.delete(listener);
  },
  setEnabled(enabled) {
    const next = Boolean(enabled);
    currentSnapshot = next;
    sessionOverride = !safeSetJson(LIVE_FEEDS_PREF_KEY, next);
    notify();
    return next;
  },
  toggle() {
    return liveFeedsStore.setEnabled(!liveFeedsStore.getSnapshot());
  },
  resetForTest() {
    sessionOverride = false;
    currentSnapshot = readStoredPreference();
    notify();
  },
};

export function useLiveFeedsPreference() {
  const enabled = useSyncExternalStore(
    liveFeedsStore.subscribe,
    liveFeedsStore.getSnapshot,
    () => false
  );
  return {
    liveFeedsEnabled: enabled,
    setLiveFeedsEnabled: liveFeedsStore.setEnabled,
    toggleLiveFeeds: liveFeedsStore.toggle,
  };
}

function readDomTheme() {
  if (typeof document === 'undefined') return 'dark';
  const attr = document.documentElement?.getAttribute?.('data-theme');
  if (attr === 'light' || attr === 'dark') return attr;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

export function useAppThemeMode() {
  const [theme, setTheme] = useState(readDomTheme);
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return undefined;
    const update = () => setTheme(readDomTheme());
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
