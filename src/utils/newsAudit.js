import {computeAuditSteps} from './newsAuditCore.js';
import {runCooperatively,drainSteps} from '../features/home/cooperativeProcessing.js';
export {computeConsensus,computeRelevance,computeFreshness,computeAnomalies} from './newsAuditCore.js';
const STORAGE_KEY_HISTORY='news_audit_history';
export function prepareNewsAuditInput(newsData,settings,history,referenceMs){
 const news=Object.fromEntries(Object.entries(newsData).filter(([,rows])=>Array.isArray(rows)).map(([section,rows])=>[section,rows.map(({id,title,source,sourceCount,allSources,publishedAt,impactScore,isBreaking})=>({id,title,source,sourceCount,allSources,publishedAt,impactScore,isBreaking}))]));
 const preferences={rankingWeights:settings?.rankingWeights,followedTopics:settings?.followedTopics?.map(({query})=>({query})),upAhead:{keywords:settings?.upAhead?.keywords},newsSources:settings?.newsSources};
 return {newsData:news,settings:preferences,history,referenceMs};
}
async function workerAudit(input,signal){
 const worker=new Worker(new URL('./newsAudit.worker.js',import.meta.url),{type:'module'});
 try{return await new Promise((resolve,reject)=>{
  let done=false;
  const settle=(fn,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);fn(value);};
  const abort=()=>settle(reject,signal.reason||new DOMException('Audit superseded','AbortError'));
  const timer=setTimeout(()=>settle(reject,Error('Audit worker timeout')),20000);
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted){abort();return;}
  worker.onmessage=({data})=>data?.result?settle(resolve,data.result):settle(reject,Error(data?.error||'Audit result unavailable'));
  worker.onerror=event=>settle(reject,Error(event.message||'Audit worker failed'));
  worker.onmessageerror=()=>settle(reject,Error('Audit worker response unavailable'));
  try{worker.postMessage(input);}catch(error){settle(reject,error);}
 });}finally{worker.terminate();}
}
export async function runFullAudit(newsData,settings,{signal}={}){
 signal?.throwIfAborted();
 let history={};try{history=JSON.parse(localStorage.getItem(STORAGE_KEY_HISTORY)||'{}')||{};}catch{/* history optional */}
 const input=prepareNewsAuditInput(newsData,settings,history,Date.now());
 let result;
 if(typeof Worker==='function')try{result=await workerAudit(input,signal);}catch(error){if(signal?.aborted)throw error;}
 if(!result){
  const steps=computeAuditSteps(input.newsData,input.settings,input.history,input.referenceMs);
  result=typeof window==='undefined'?drainSteps(steps):await runCooperatively(steps,{signal});
 }
 signal?.throwIfAborted();
 try{localStorage.setItem(STORAGE_KEY_HISTORY,JSON.stringify(result.newHistory));}catch{/* audit history optional */}
 return result.combinedAudit;
}
