import { useMemo } from 'react';
import { useSettings } from '../../../context/SettingsContext.jsx';
import { useProviderResource } from '../useProviderResource.js';
import { normalizeTimelineSettings } from '../homeSettings.js';
import { buildTimelineEvents, timelineBuckets } from './timelineEngine.js';
export function useTimelineViewModel() {
  const { settings } = useSettings();
  const resource = useProviderResource('nw.home.timeline.v1');
  const buckets = useMemo(() => {
    const options=normalizeTimelineSettings(settings?.timeline);
    return timelineBuckets(buildTimelineEvents(resource.rows,options,resource.now),options.grouping);
  }, [resource.rows,resource.now,settings?.timeline]);
  return { ...resource, buckets };
}
