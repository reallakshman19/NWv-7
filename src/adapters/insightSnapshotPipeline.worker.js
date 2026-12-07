import {runInsightPipeline} from '../insight/src/index.ts';
import {normalizeRawStories} from './insightNormalizeRows.js';
import {compactInsightSelection} from '../data/observability/insightSelectionAudit.js';
self.onmessage=async({data})=>{
  if(data?.type!=='run')return;
  try{
    const {slots,cfg,previousClusterSizes,detailRowLimit}=data;
    const fetcher=slot=>normalizeRawStories(slots[slot]||[],slot,cfg,slots[slot]?.[0]?._snapshotObservedAt??Date.now());
    const observe=event=>self.postMessage({type:'progress',event:event.phase==='selection'?compactInsightSelection(event,detailRowLimit):event});
    const result=await runInsightPipeline(fetcher,cfg,previousClusterSizes,undefined,observe);
    self.postMessage({type:'result',result});
  }catch(error){self.postMessage({type:'error',message:error?.message||String(error)});}
};
