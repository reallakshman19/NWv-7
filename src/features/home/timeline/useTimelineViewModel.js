import { useMemo } from 'react';
import { useSettings } from '../../../context/SettingsContext.jsx';
import { useProviderResource } from '../useProviderResource.js';
import { buildTimeline } from './timelineEngine.js';
export function useTimelineViewModel() {
  const { settings } = useSettings();
  const resource = useProviderResource('nw.home.timeline.v1');
  const articles = useMemo(() => buildTimeline(resource.rows, settings?.timeline), [resource.rows, settings?.timeline]);
  return { ...resource, articles };
}
