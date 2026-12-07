import { useMemo } from 'react';
import { useSettings } from '../../../context/SettingsContext.jsx';
import { useProviderResource } from '../useProviderResource.js';
import { normalizeTimelineSettings, normalizeAcquisition } from '../homeSettings.js';
import {resolveReadingWindow,firstReadingRows} from '../readingWindow.js';
import { buildTimelineEvents,timelineEventSteps,timelineBuckets,reconcileEventKeys } from './timelineEngine.js';
import {useHomeProcessing} from '../useHomeProcessing.js';
const makeWorker=()=>new Worker(new URL('./timeline.worker.js',import.meta.url),{type:'module'});
const empty=[];
export function useTimelineViewModel({foreground=true,executionPolicy='on-demand'}={}) {
  const { settings } = useSettings();
  const normalized=normalizeTimelineSettings(settings?.timeline);
  const {showImages,showSummaries,...engineSettings}=normalized;
  // Display-only toggles cannot trigger acquisition or worker recomposition.
  const engineKey=JSON.stringify(engineSettings);
  const preferences=useMemo(()=>JSON.parse(engineKey),[engineKey]);
  const acquisitionKey=JSON.stringify(normalizeAcquisition(preferences));
  const resource = useProviderResource('nw.home.timeline.v1','home-timeline',acquisitionKey,foreground);
  const reading=useMemo(()=>resolveReadingWindow(resource.rows,preferences,resource.now),[resource.rows,preferences,resource.now]);
  const result=useHomeProcessing({mode:'home-timeline',rows:resource.rows,preferences:reading.preferences,now:resource.now,makeWorker,steps:timelineEventSteps,initial:empty,reconcile:reconcileEventKeys,foreground,executionPolicy});
  const policyChanged=result.committed?.preferences!==reading.preferences;
  const permitted=useMemo(()=>new Set(resource.rows.map(row=>row.key)),[resource.rows]);
  const previousAllowed=useMemo(()=>result.value.every(event=>event.allReports.every(row=>permitted.has(row.key))),[result.value,permitted]);
  const needsPreview=!result.value.length||!result.current&&(policyChanged||!previousAllowed);
  const preview=useMemo(()=>foreground&&needsPreview?buildTimelineEvents(firstReadingRows(resource.rows,reading.preferences,resource.now),reading.preferences,resource.now):empty,[foreground,needsPreview,resource.rows,reading.preferences,resource.now]);
  const showingPreview=needsPreview&&preview.length>0&&!result.current;
  const events=needsPreview&&!result.current?preview:result.value;
  const buckets=useMemo(()=>timelineBuckets(events,preferences.grouping),[events,preferences.grouping]);
  return {...resource,buckets,showImages,showSummaries,processing:result.processing,processingWarning:result.warning,showingPreview,olderSince:reading.olderSince};
}
