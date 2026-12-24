import { useEffect, useSyncExternalStore } from 'react';
import { LEFT_ALONE, createSharedPlanStore, nextCheck } from '../../services/sharedPlan/sharedPlanStore.js';

let shared = null;
export const sharedPlanStore = () => (shared ||= createSharedPlanStore());

// Looks for changes once when Planner opens or comes back into view, and then
// regularly only while the shared plan itself is on screen.
export function useSharedPlan(active) {
  const store = sharedPlanStore();
  const state = useSyncExternalStore(store.subscribe, store.get);
  const watching = Boolean(state?.plan) && !state.ended;
  useEffect(() => {
    if (!watching) return undefined;
    let timer = 0, stopped = false, failures = 0, used = Date.now();
    const check = async () => {
      clearTimeout(timer);
      if (document.hidden) return;
      await store.sync();
      failures = store.get()?.problem ? failures + 1 : 0;
      clearTimeout(timer);
      if (active && !stopped) timer = setTimeout(check, nextCheck({ unused: Date.now() - used, failures }));
    };
    const onUse = () => { const rested = Date.now() - used > LEFT_ALONE; used = Date.now(); if (rested) check(); };
    check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    window.addEventListener('pointerdown', onUse);
    window.addEventListener('keydown', onUse);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      window.removeEventListener('pointerdown', onUse);
      window.removeEventListener('keydown', onUse);
    };
  }, [active, store, watching]);
  return { store, state };
}
