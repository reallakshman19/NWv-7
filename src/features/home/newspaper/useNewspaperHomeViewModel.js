import { useMemo } from 'react';
import { useSettings } from '../../../context/SettingsContext.jsx';
import { useProviderResource } from '../useProviderResource.js';
import { normalizeNewspaperHomeSettings } from '../homeSettings.js';
import { newspaperCompositionSteps } from './newspaperEngine.js';
import {useHomeProcessing} from '../useHomeProcessing.js';
import {useEditionArchive} from './useEditionArchive.js';
const makeWorker=()=>new Worker(new URL('./newspaper.worker.js',import.meta.url),{type:'module'});
const empty={headlines:[],leads:[],briefs:[],enableImages:true,candidateCount:0,distinctCoverageCount:0};
export function useNewspaperHomeViewModel() {
  const { settings } = useSettings();
  const resource = useProviderResource('nw.home.newspaper.v1');
  const preferences=useMemo(()=>normalizeNewspaperHomeSettings(settings?.newspaper),[settings?.newspaper]);
  const result=useHomeProcessing({rows:resource.rows,preferences,now:resource.now,makeWorker,steps:newspaperCompositionSteps,initial:empty});
  const archive=useEditionArchive(result.value,preferences.retentionDays);
  return {...resource,edition:archive.selectedEdition||result.value,processing:result.processing,processingWarning:result.warning,archive};
}
