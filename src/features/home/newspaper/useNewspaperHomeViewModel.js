import { useMemo } from 'react';
import { useSettings } from '../../../context/SettingsContext.jsx';
import { useProviderResource } from '../useProviderResource.js';
import { normalizeNewspaperHomeSettings, normalizeAcquisition } from '../homeSettings.js';
import { newspaperCompositionSteps } from './newspaperEngine.js';
import {useHomeProcessing} from '../useHomeProcessing.js';
import {useEditionArchive} from './useEditionArchive.js';
const makeWorker=()=>new Worker(new URL('./newspaper.worker.js',import.meta.url),{type:'module'});
const empty={headlines:[],leads:[],briefs:[],enableImages:true,candidateCount:0,distinctCoverageCount:0};
export function useNewspaperHomeViewModel() {
  const { settings } = useSettings();
  const preferences=useMemo(()=>normalizeNewspaperHomeSettings(settings?.newspaper),[settings?.newspaper]);
  const acquisitionKey=JSON.stringify(normalizeAcquisition(preferences));
  const resource = useProviderResource('nw.home.newspaper.v1','home-newspaper',acquisitionKey);
  const result=useHomeProcessing({mode:'home-newspaper',rows:resource.rows,preferences,now:resource.now,makeWorker,steps:newspaperCompositionSteps,initial:empty});
  const archive=useEditionArchive(result.value,preferences.retentionDays,preferences.editionSchedule,resource.now,result.processing||resource.loading,resource.at);
  return {...resource,edition:archive.selectedEdition||result.value,processing:result.processing,processingWarning:result.warning,archive};
}
