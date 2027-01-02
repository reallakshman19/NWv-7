import { useSyncExternalStore } from 'react';
import { healthVisibility } from '../data/observability/visibilityPreference.js';

/** True when the maintenance controls show: turned on in Settings, or a local preview. */
export function useMaintenance() {
  return useSyncExternalStore(healthVisibility.subscribe, healthVisibility.get, healthVisibility.get);
}
