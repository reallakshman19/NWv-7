// "Try the new story ranking" on this device only. Off unless somebody turned it on.
// Kept outside the app settings, so turning it on or off starts no refresh and changes no backup.
export const NEW_RANKING_KEY = 'newsapp.main.newRanking';

export function createNewRankingPreference(storageFactory = () => globalThis.localStorage) {
  let on = false;
  try { on = storageFactory()?.getItem(NEW_RANKING_KEY) === 'on'; } catch { /* storage unavailable: stays off */ }
  const listeners = new Set();
  return {
    get: () => on,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    set(next) {
      if (Boolean(next) === on) return;
      on = Boolean(next);
      try { if (on) storageFactory()?.setItem(NEW_RANKING_KEY, 'on'); else storageFactory()?.removeItem(NEW_RANKING_KEY); } catch { /* holds for this visit */ }
      for (const listener of listeners) listener();
    },
  };
}
export const newRankingPreference = createNewRankingPreference();
