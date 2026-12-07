import {runInsightPipeline} from '../insight/src/index.ts';
import {normalizeRawStories} from './insightNormalizeRows.js';
self.onmessage=async({data})=>{
  if(data?.type!=='run')return;
  try{
    const {slots,cfg,previousClusterSizes,includeDetails}=data;
    const fetcher=slot=>normalizeRawStories(slots[slot]||[],slot,cfg,slots[slot]?.[0]?._snapshotObservedAt??Date.now());
    const observe=event=>{
      if(event.phase==='selection'&&!includeDetails){
        // Preserve ranking counts, invalid-score detection and exclusion counts
        // without cloning the full parent graph for summary/off diagnostics.
        self.postMessage({type:'progress',event:{...event,ranked:event.ranked.map(p=>({finalParentScore:p.finalParentScore})),topParents:event.topParents.map(p=>({parentId:p.parentId})),excludedEvidence:new Map([...event.excludedEvidence.keys()].map(k=>[k,null]))}});
      }else self.postMessage({type:'progress',event});
    };
    const result=await runInsightPipeline(fetcher,cfg,previousClusterSizes,undefined,observe);
    self.postMessage({type:'result',result});
  }catch(error){self.postMessage({type:'error',message:error?.message||String(error)});}
};
