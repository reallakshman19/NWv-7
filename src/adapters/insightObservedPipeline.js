import {pruneInsightResult} from '../services/insightRetentionResult.js';
import {prepareFeaturedEditorialEvidence} from '../services/insightEditorialBrief.js';
import {attachStoryRegistry,chooseStoryHistory} from '../services/insightStoryRegistry.js';
import {runSnapshotInsightWorker,collectSnapshotInput} from './insightSnapshotWorker.js';
import {normalizeRawStories} from './insightNormalizeRows.js';
import {buildFeatureReuse,featureReuseIndex} from './insightFeatureReuse.js';
import {runInsightPipeline as runCore} from '../insight/src/index.ts';
import {beginOperation} from '../data/diagnosticsStore.js';
import {detailLimit,publishAuditRows} from '../data/observability/rankingAudit.js';
import {compactInsightSelection} from '../data/observability/insightSelectionAudit.js';
const VERSION='insight-pipeline-post-tree-quality-v1';
export async function runInsightPipeline(fetcher,cfg,previousClusterSizes,backgroundPrewarmCallback,{signal,previousResult,observedAt,attachRegistry=true}={}){
 const finish=beginOperation({moduleId:'insight',operation:'pipeline',stage:'acquisition',policyVersion:VERSION});
 let processing=null,selection=null;
 const observe=event=>{
  if(event.phase==='slot'){
   const span=beginOperation({moduleId:'insight',operation:'snapshot-slot',scopeId:event.slot,stage:'acquisition',traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId});
   span({outcome:event.outcome,usable:event.outcome==='success'?null:false,reasonCodes:event.outcome==='failed'?['FEED-09']:[],metrics:{outputCount:event.count}});
  }else if(event.phase==='processing-start'){
   processing?.({outcome:'partial',reasonCodes:['PROC-02']});
   processing=beginOperation({moduleId:'insight',operation:'cluster-ranking',stage:'ranking',traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId,policyVersion:VERSION});
  }else if(event.phase==='selection'){
   selection=event.compact?event:compactInsightSelection(event,detailLimit('insight'));
   const {invalid,inputCount,normalizedCount,duplicateCount,rejectedCount,outputCount,rankedCount,parentRows,exclusionRows}=selection;
   processing?.({outcome:invalid?'partial':'success',usable:true,reasonCodes:invalid?['PROC-03']:[],metrics:{inputCount,normalizedCount,duplicateCount,rejectedCount,outputCount}});
   processing=null;
   // Existing journal dispatch owns bounded delivery and persistence. Only
   // numeric audit rows reach it, never the complete unselected parent graph.
   const activeLimit=detailLimit('insight');
   if(activeLimit)try{
    publishAuditRows(finish,'insight','insight-parent',rankedCount,i=>parentRows[i],{policyVersion:VERSION,limit:Math.min(activeLimit,parentRows.length)});
    publishAuditRows(finish,'insight','insight-exclusion',rejectedCount,i=>exclusionRows[i],{stage:'filter',policyVersion:VERSION,limit:Math.min(activeLimit,exclusionRows.length)});
   }catch{/* optional */}
  }
 };
 try{
  signal?.throwIfAborted();
  let result;
  const prepared=typeof fetcher?.snapshotRawFetcher==='function'?await collectSnapshotInput(fetcher.snapshotRawFetcher,signal):null;
  const reuse=prepared?buildFeatureReuse(previousResult):[];
  if(typeof Worker==='function'&&prepared){
   try{result=await runSnapshotInsightWorker(fetcher.snapshotRawFetcher,cfg,previousClusterSizes,observe,()=>detailLimit('insight'),signal,prepared,reuse);}
   catch(error){
    if(signal?.aborted)throw error;
    processing?.({outcome:'partial',reasonCodes:['PROC-02']});processing=null;
    const recover=beginOperation({moduleId:'insight',operation:'worker-recovery',stage:'ranking',traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId});
    recover({outcome:'partial',reasonCodes:['PROC-02']});
   }
  }
  signal?.throwIfAborted();
  if(!result){
   const reuseIndex=featureReuseIndex(reuse);
   const input=prepared?async slot=>{
    if(prepared.slots[slot]?.failed)throw new Error('Snapshot slot unavailable');
    return normalizeRawStories(prepared.slots[slot]?.rows||[],slot,cfg,prepared.referenceMs,reuseIndex);
   }:fetcher;
   result=await runCore(input,cfg,previousClusterSizes,prepared?undefined:backgroundPrewarmCallback,observe,prepared?{referenceMs:prepared.referenceMs,signal,yieldControl:()=>new Promise(resolve=>setTimeout(resolve,0))}:undefined);
   try{prepareFeaturedEditorialEvidence(result,reuseIndex);}catch(error){console.warn('[Insight] editorial preparation unavailable; lazy reader retained',error);}
  }
  signal?.throwIfAborted();
  finish({outcome:result.parents.length?'success':'unknown',usable:result.parents.length?true:null,metrics:{inputCount:selection?.inputCount,outputCount:result.parents.length}});
  // The manual/live recovery pipeline gets the same continuity projection.
  const stamp=Math.max(Number(observedAt)||0,Number(fetcher.topStoriesAuthority?.rankedAt)||0)||prepared?.referenceMs||Date.now();
  const projected=attachRegistry?attachStoryRegistry(result,chooseStoryHistory(previousResult,fetcher.publishedStoryRegistry,stamp),stamp):result;
  return pruneInsightResult(fetcher.topStoriesAuthority?{...projected,topStoriesAuthority:fetcher.topStoriesAuthority}:projected,prepared?.referenceMs??Date.now());
 }catch(error){const aborted=signal?.aborted;processing?.({outcome:aborted?'superseded':'failed',reasonCodes:[aborted?'APP-10':'PROC-02']});finish({outcome:aborted?'superseded':'failed',reasonCodes:[aborted?'APP-10':'PROC-01']});throw error;}
}
