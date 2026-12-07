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
export function useNewspaperHomeViewModel({foreground=true,executionPolicy='on-demand'}={}) {
  const { settings } = useSettings();
  const preferences=useMemo(()=>normalizeNewspaperHomeSettings(settings?.newspaper),[settings?.newspaper]);
  const {enableImages,retentionDays,editionSchedule,...engineSettings}=preferences;
  const engineKey=JSON.stringify(engineSettings);
  const composition=useMemo(()=>JSON.parse(engineKey),[engineKey]);
  const acquisitionKey=JSON.stringify(normalizeAcquisition(preferences));
  const resource = useProviderResource('nw.home.newspaper.v1','home-newspaper',acquisitionKey,foreground);
  const reading=useMemo(()=>resolveReadingWindow(resource.rows,composition,resource.now),[resource.rows,composition,resource.now]);
  const result=useHomeProcessing({mode:'home-newspaper',rows:resource.rows,preferences:reading.preferences,now:resource.now,makeWorker,steps:newspaperCompositionSteps,initial:empty,foreground,executionPolicy});
  const policyChanged=result.committed?.preferences!==reading.preferences;
  const permitted=useMemo(()=>new Set(resource.rows.map(row=>row.key)),[resource.rows]);
  const previousAllowed=useMemo(()=>[...result.value.headlines,...result.value.leads,...result.value.briefs].every(row=>permitted.has(row.key)&&(row.relatedCoverage||[]).every(other=>permitted.has(other.key))),[result.value,permitted]);
  const needsPreview=!result.value.headlines.length||!result.current&&(policyChanged||!previousAllowed);
  const preview=useMemo(()=>foreground&&needsPreview?composeNewspaper(firstReadingRows(resource.rows,reading.preferences,resource.now),reading.preferences.editorialRanking==='classic'?{...reading.preferences,editorialRanking:'chronological'}:reading.preferences,resource.now):empty,[foreground,needsPreview,resource.rows,reading.preferences,resource.now]);
  const previewActive=needsPreview&&!result.current;
  const current=result.current;
  const liveEdition=useMemo(()=>{
    const edition=previewActive?preview:result.value;
    const reports=current?resource.rows:[...edition.headlines,...edition.leads,...edition.briefs].flatMap(row=>[row,...(row.relatedCoverage||[])]);
    const contentAt=reports.reduce((latest,row)=>Math.max(latest,Number(row.contentObservedAt)||Number(row.observedAt)||0),0)||null;
    return {...edition,enableImages,partial:!current||resource.loading,contentAt};
  },[previewActive,preview,result.value,enableImages,current,resource.loading,resource.rows]);
  const archive=useEditionArchive(liveEdition,retentionDays,editionSchedule,resource.now,!result.current||resource.loading,resource.at);
  const showingPreview=!archive.selectedEdition&&previewActive;
  return {...resource,edition:{...(archive.selectedEdition||liveEdition),enableImages:preferences.enableImages},processing:result.processing,processingWarning:result.warning||(liveEdition.rankingFallback?'Some editorial scores unavailable; freshness ordering used.':null),editorialRanking:preferences.editorialRanking,archive,showingPreview,olderSince:archive.selectedEdition?null:reading.olderSince};
}
