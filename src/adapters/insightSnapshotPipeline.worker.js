import {runInsightPipeline} from '../insight/src/index.ts';
import {normalizeRawStories} from './insightNormalizeRows.js';
import {prepareFeaturedEditorialEvidence} from '../services/insightEditorialBrief.js';
import {featureReuseIndex} from './insightFeatureReuse.js';
import {compactInsightSelection} from '../data/observability/insightSelectionAudit.js';
// Retain the ranked graph inside the worker; choose capture at completion.
let completed=null;
self.onmessage=async({data})=>{
  if(data?.type==='selection-limit'){
    if(!completed)return;
    const {result,selection}=completed;completed=null;
    try{
      if(selection)self.postMessage({type:'progress',event:compactInsightSelection(selection,data.limit)});
    }catch{/* audit is advisory */}
    try{self.postMessage({type:'result',result});}
    catch(error){self.postMessage({type:'error',message:error?.message||String(error)});}
    return;
  }
  if(data?.type!=='run')return;
  try{
    const {snapshot,cfg,previousClusterSizes,reuse}=data;
    const prior=featureReuseIndex(reuse);
    const {slots,referenceMs}=snapshot;
    const fetcher=async slot=>{
      if(slots[slot]?.failed)throw new Error('Snapshot slot unavailable');
      return normalizeRawStories(slots[slot]?.rows||[],slot,cfg,referenceMs,prior);
    };
    let selection=null;
    const observe=event=>{
      if(event.phase==='selection')selection=event;
      else self.postMessage({type:'progress',event});
    };
    const result=await runInsightPipeline(fetcher,cfg,previousClusterSizes,undefined,observe,{referenceMs});
    try{prepareFeaturedEditorialEvidence(result,prior);}catch(error){console.warn('[Insight] editorial precomputation unavailable; lazy reader retained',error);}
    completed={result,selection};
    self.postMessage({type:'selection-ready'});
  }catch(error){self.postMessage({type:'error',message:error?.message||String(error)});}
};
