import {runInsightPipeline as runCore} from '../insight/src/index.ts';
import {beginOperation,recordOperation} from '../data/diagnosticsStore.js';
import {detailLimit,publishAuditRows,insightParentAuditRow} from '../data/observability/rankingAudit.js';
const VERSION='insight-pipeline-post-tree-quality-v1';
export async function runInsightPipeline(fetcher,cfg,previousClusterSizes,backgroundPrewarmCallback){
 const finish=beginOperation({moduleId:'insight',operation:'pipeline',stage:'acquisition',policyVersion:VERSION});
 let processing=null,selection=null;
 const observe=event=>{
  if(event.phase==='slot'){
   const span=beginOperation({moduleId:'insight',operation:'snapshot-slot',scopeId:event.slot,stage:'acquisition',traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId});
   span({outcome:event.outcome,usable:event.outcome==='success'?null:false,reasonCodes:event.outcome==='failed'?['FEED-09']:[],metrics:{outputCount:event.count}});
  }else if(event.phase==='processing-start'){
   processing=beginOperation({moduleId:'insight',operation:'cluster-ranking',stage:'ranking',traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId,policyVersion:VERSION});
  }else if(event.phase==='selection'){
   selection=event;
   const invalid=event.ranked.some(p=>!Number.isFinite(p.finalParentScore));
   processing?.({outcome:invalid?'partial':'success',usable:true,reasonCodes:invalid?['PROC-03']:[],metrics:{inputCount:event.inputCount,normalizedCount:event.eligibleCount,duplicateCount:Math.max(0,event.inputCount-event.dedupedCount),rejectedCount:event.excludedEvidence.size,outputCount:event.topParents.length}});
   if(detailLimit('insight'))try{
    const chosen=new Map(event.topParents.map((p,i)=>[p.parentId,i+1]));
    publishAuditRows(finish,'insight','insight-parent',event.ranked.length,i=>insightParentAuditRow(event.ranked[i],i,chosen.get(event.ranked[i].parentId)),{policyVersion:VERSION});
    const exclusions=[...event.excludedEvidence.values()].slice(0,detailLimit('insight'));
    publishAuditRows(finish,'insight','insight-exclusion',event.excludedEvidence.size,i=>({ordinal:i+1,disposition:'EXCLUDED',reasons:[exclusions[i]?.reason]}),{stage:'filter',policyVersion:VERSION});
   }catch{/* optional */}
  }
 };
 try{
  const result=await runCore(fetcher,cfg,previousClusterSizes,backgroundPrewarmCallback,observe);
  finish({outcome:result.parents.length?'success':'unknown',usable:result.parents.length?true:null,metrics:{inputCount:selection?.inputCount,outputCount:result.parents.length}});
  return result;
 }catch(error){processing?.({outcome:'failed',reasonCodes:['PROC-02']});finish({outcome:'failed',reasonCodes:['PROC-01']});throw error;}
}
