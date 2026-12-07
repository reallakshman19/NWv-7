import {beginOperation} from '../../data/diagnosticsStore.js';
import {detailLimit} from '../../data/observability/rankingAudit.js';
import {publishTopStoriesEvaluation} from './topStoriesRanker.js';
import {TOP_STORIES_RANKER_VERSION,evaluateTopStoriesSteps} from './topStoriesCore.js';
import {compactTopStoriesEvaluation} from '../../data/observability/topStoriesAuditProjection.js';
import {runCooperatively} from '../../features/home/cooperativeProcessing.js';
import {prepareSectionRanking,prepareSectionRankingSteps} from './sectionsRanking.js';
import {homeScheduler,homePriority} from '../../features/home/homeExecution.js';

// The worker owns deduplication, scoring and selection. Fallback receives
// exactly the original pool and invokes the established synchronous ranker.
export function rankSectionPool(pool,options,rankFallback,{signal}={}){
 return homeScheduler.schedule({mode:'classic',...homePriority('classic'),signal,run:()=>rankSectionPoolNow(pool,options,rankFallback,signal)});
}
async function rankSectionPoolNow(pool,options,rankFallback,signal){
 signal?.throwIfAborted();
 if(typeof Worker==='function'){
  const finish=beginOperation({moduleId:'main',operation:'top-stories-ranking',stage:'ranking',policyVersion:TOP_STORIES_RANKER_VERSION});
  let worker;
  try{
   worker=new Worker(new URL('./sectionsRanking.worker.js',import.meta.url),{type:'module'});
   const response=await new Promise((resolve,reject)=>{
    let done=false;
    const settle=(fn,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);fn(value);};
    const abort=()=>settle(reject,signal.reason||new DOMException('Ranking cancelled','AbortError'));
    const timer=setTimeout(()=>settle(reject,new Error('Ranking worker timeout')),30000);
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();return;}
    worker.onmessage=({data})=>{
     if(data?.type==='ranked'){
      try{worker.postMessage({type:'detail',limit:detailLimit('main')});}catch(error){settle(reject,error);}
     }else if(data?.type==='result')settle(resolve,data);
     else if(data?.type==='error')settle(reject,new Error(data.message));
    };
    worker.onerror=event=>settle(reject,new Error(event.message||'Ranking worker failed'));
    worker.onmessageerror=()=>settle(reject,new Error('Ranking response unavailable'));
    try{worker.postMessage({type:'run',pool,options});}catch(error){settle(reject,error);}
   });
   signal?.throwIfAborted();
   publishTopStoriesEvaluation(finish,response.summary);
   return {frontPage:response.frontPage,duplicateHints:response.duplicateHints,fallback:false};
  }catch(error){
   finish({outcome:signal?.aborted?'superseded':'partial',usable:null,reasonCodes:[signal?.aborted?'APP-10':'PROC-02']});
   if(signal?.aborted)throw error;
  }finally{worker?.terminate();}
 }
 signal?.throwIfAborted();
 // Node replay callers keep their existing synchronous adapter. In browsers
 // drain the very same core in slices, including the expensive pairwise stage.
 if(typeof window==='undefined'){
  const {input,duplicateHints}=prepareSectionRanking(pool);
  return {frontPage:rankFallback(input,options),duplicateHints,fallback:true};
 }
 const finish=beginOperation({moduleId:'main',operation:'top-stories-ranking',stage:'ranking',policyVersion:TOP_STORIES_RANKER_VERSION});
 try{
  const {input,duplicateHints}=await runCooperatively(prepareSectionRankingSteps(pool),{signal});
  const evaluation=await runCooperatively(evaluateTopStoriesSteps(input,options),{signal});
  signal?.throwIfAborted();
  publishTopStoriesEvaluation(finish,compactTopStoriesEvaluation(evaluation,detailLimit('main')));
  return {frontPage:evaluation.selected,duplicateHints,fallback:true};
 }catch(error){finish({outcome:signal?.aborted?'superseded':'failed',reasonCodes:[signal?.aborted?'APP-10':'PROC-02']});throw error;}
}
