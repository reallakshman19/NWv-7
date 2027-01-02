import { useMemo } from 'react';
import { moreGroups } from '../config/morePage.js';
import { useMaintenance } from '../hooks/useMaintenance.js';
import { useSettings } from '../context/SettingsContext';

export function useMorePageViewModel() {
  const { settings } = useSettings();
  const maintenance = useMaintenance();
  return useMemo(() => ({ groups: moreGroups(settings, maintenance) }), [settings, maintenance]);
}
