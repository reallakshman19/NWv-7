import { useMemo } from 'react';
import { moreGroups } from '../config/morePage.js';
import { useSettings } from '../context/SettingsContext';

export function useMorePageViewModel() {
  const { settings } = useSettings();
  return useMemo(() => ({ groups: moreGroups(settings) }), [settings]);
}
