import {runInsightPipeline} from '../insight/src/index.ts';
import {normalizeRawStories} from './insightNormalizeRows.js';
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
    const {slots,cfg,previousClusterSizes}=data;
    const fetcher=slot=>normalizeRawStories(slots[slot]||[],slot,cfg,slots[slot]?.[0]?._snapshotObservedAt??Date.now());
    let selection=null;
    const observe=event=>{
      if(event.phase==='selection')selection=event;
      else self.postMessage({type:'progress',event});
    };
    const result=await runInsightPipeline(fetcher,cfg,previousClusterSizes,undefined,observe);
    completed={result,selection};
    self.postMessage({type:'selection-ready'});
  }catch(error){self.postMessage({type:'error',message:error?.message||String(error)});}
};
