import { useMemo } from 'react';
import { useSettings } from '../../../context/SettingsContext.jsx';
import { useProviderResource } from '../useProviderResource.js';
import { normalizeTimelineSettings } from '../homeSettings.js';
import { timelineEventSteps,timelineBuckets,reconcileEventKeys } from './timelineEngine.js';
import {useHomeProcessing} from '../useHomeProcessing.js';
const makeWorker=()=>new Worker(new URL('./timeline.worker.js',import.meta.url),{type:'module'});
const empty=[];
export function useTimelineViewModel() {
  const { settings } = useSettings();
  const resource = useProviderResource('nw.home.timeline.v1');
  const preferences=useMemo(()=>normalizeTimelineSettings(settings?.timeline),[settings?.timeline]);
  const result=useHomeProcessing({rows:resource.rows,preferences,now:resource.now,makeWorker,steps:timelineEventSteps,initial:empty,reconcile:reconcileEventKeys});
  const buckets=useMemo(()=>timelineBuckets(result.value,preferences.grouping),[result.value,preferences.grouping]);
  return {...resource,buckets,processing:result.processing,processingWarning:result.warning};
}
