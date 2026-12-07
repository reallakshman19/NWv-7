import {beginOperation} from '../../data/diagnosticsStore.js';
import {detailLimit} from '../../data/observability/rankingAudit.js';
import {publishTopStoriesEvaluation} from './topStoriesRanker.js';
import {TOP_STORIES_RANKER_VERSION} from './topStoriesCore.js';
import {prepareSectionRanking} from './sectionsRanking.js';
import {homeScheduler,homePriority} from '../../features/home/homeExecution.js';

// The worker owns deduplication, scoring and selection. Fallback receives
// exactly the original pool and invokes the established synchronous ranker.
export function rankSectionPool(pool,options,rankFallback){
 return homeScheduler.schedule({mode:'classic',...homePriority('classic'),run:()=>rankSectionPoolNow(pool,options,rankFallback)});
}
async function rankSectionPoolNow(pool,options,rankFallback){
 if(typeof Worker==='function'){
  const finish=beginOperation({moduleId:'main',operation:'top-stories-ranking',stage:'ranking',policyVersion:TOP_STORIES_RANKER_VERSION});
  let worker;
  try{
   worker=new Worker(new URL('./sectionsRanking.worker.js',import.meta.url),{type:'module'});
   const response=await new Promise((resolve,reject)=>{
    let done=false;
    const settle=(fn,value)=>{if(done)return;done=true;clearTimeout(timer);fn(value);};
    const timer=setTimeout(()=>settle(reject,new Error('Ranking worker timeout')),30000);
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
   publishTopStoriesEvaluation(finish,response.summary);
   return {frontPage:response.frontPage,duplicateHints:response.duplicateHints};
  }catch{
   finish({outcome:'partial',usable:null,reasonCodes:['PROC-02']});
  }finally{worker?.terminate();}
 }
 const {input,duplicateHints}=prepareSectionRanking(pool);
 return {frontPage:rankFallback(input,options),duplicateHints};
}
