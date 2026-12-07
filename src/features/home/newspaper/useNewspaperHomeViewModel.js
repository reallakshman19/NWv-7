import { useMemo } from 'react';
import { useSettings } from '../../../context/SettingsContext.jsx';
import { useProviderResource } from '../useProviderResource.js';
import { normalizeNewspaperHomeSettings, normalizeAcquisition } from '../homeSettings.js';
import {resolveReadingWindow,firstReadingRows} from '../readingWindow.js';
import { composeNewspaper,newspaperCompositionSteps } from './newspaperEngine.js';
import {useHomeProcessing} from '../useHomeProcessing.js';
import {useEditionArchive} from './useEditionArchive.js';
const makeWorker=()=>new Worker(new URL('./newspaper.worker.js',import.meta.url),{type:'module'});
const empty={headlines:[],leads:[],briefs:[],enableImages:true,candidateCount:0,distinctCoverageCount:0};
export function useNewspaperHomeViewModel() {
  const { settings } = useSettings();
  const preferences=useMemo(()=>normalizeNewspaperHomeSettings(settings?.newspaper),[settings?.newspaper]);
  const acquisitionKey=JSON.stringify(normalizeAcquisition(preferences));
  const resource = useProviderResource('nw.home.newspaper.v1','home-newspaper',acquisitionKey);
  const reading=useMemo(()=>resolveReadingWindow(resource.rows,preferences,resource.now),[resource.rows,preferences,resource.now]);
  const result=useHomeProcessing({mode:'home-newspaper',rows:resource.rows,preferences:reading.preferences,now:resource.now,makeWorker,steps:newspaperCompositionSteps,initial:empty});
  const preview=useMemo(()=>result.value.headlines.length?empty:composeNewspaper(firstReadingRows(resource.rows,reading.preferences,resource.now),reading.preferences,resource.now),[result.value.headlines.length,resource.rows,reading.preferences,resource.now]);
  const previewActive=!result.value.headlines.length&&preview.headlines.length>0;
  const liveEdition=useMemo(()=>({...((previewActive?preview:result.value)),enableImages:preferences.enableImages,partial:previewActive||result.processing||resource.loading}),[previewActive,preview,result.value,preferences.enableImages,result.processing,resource.loading]);
  const archive=useEditionArchive(liveEdition,preferences.retentionDays,preferences.editionSchedule,resource.now,result.processing||resource.loading||previewActive,resource.at);
  const showingPreview=!archive.selectedEdition&&previewActive;
  return {...resource,edition:{...(archive.selectedEdition||liveEdition),enableImages:preferences.enableImages},processing:result.processing,processingWarning:result.warning,archive,showingPreview,olderSince:archive.selectedEdition?null:reading.olderSince};
}
