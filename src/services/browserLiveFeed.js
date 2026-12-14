import {parseLiveFeedSteps,assembleLiveSectionsData,readResponseTextWithLimit} from './liveFeedCore.js';
import {livePublisherCoverage} from './livePublisherCoverage.js';
import {stableJson} from '../utils/canonicalJsonCore.js';
import {isAuthorityStoryUsable} from '../adapters/sectionsSnapshotAuthority.js';
async function hash(value,algorithm){
 const bytes=await crypto.subtle.digest(algorithm,new TextEncoder().encode(String(value)));
 return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function parseBrowserLiveFeed(xml,lane,now){
 const steps=parseLiveFeedSteps(xml,lane,now);
 let step=steps.next();while(!step.done)step=steps.next(await hash(step.value,'SHA-1'));return step.value;
}
export async function assembleBrowserLivePublication(results,now,sections,selected=results.map(row=>row.lane)){
 const {nowMs: _nowMs,...input}=assembleLiveSectionsData(results,now);
 const sectionPublication={},sourceCoverage={};
 for(const key of sections){
  const rows=results.filter(r=>r.lane.sectionKey===key);
  const good=rows.some(r=>r.disposition==='OK'&&r.items.some(item=>isAuthorityStoryUsable(item,key,now)));
  sectionPublication[key]={status:good?'fresh':'unavailable',fetchedAt:good?now:0};
  sourceCoverage[key]={attempted:rows.length,successful:rows.filter(r=>r.disposition==='OK').length};
 }
 return {schemaVersion:2,fetchedAt:now,contentHash:await hash(stableJson(input),'SHA-256'),sections:input.sectionItems,
  sectionPublication,sourceCoverage,publisherCoverage:livePublisherCoverage(selected,results,now),provisional:true,acquisitionReceipt:{attemptedLanes:results.length,successfulLanes:results.filter(r=>r.disposition==='OK').length}};
}
export async function fetchBrowserLivePublication(endpoint,{signal,targets=null}={}){
 const root=new URL(endpoint);if(root.protocol!=='https:'||root.username||root.password||root.search||root.hash)throw Error('invalid_streaming_endpoint');root.pathname=root.pathname.replace(/\/sections\/?$/,'/');if(!root.pathname.endsWith('/'))root.pathname+='/';
 const read=async path=>fetch(new URL(path,root),{signal,credentials:'omit',redirect:'error',cache:'no-store'});
 const planPath=targets?.length?'plan?'+new URLSearchParams({sections:targets.join(',')}):'plan';
 const response=await read(planPath);if(!response.ok)throw Error('streaming_plan_unavailable');
 const plan=await response.json();
 if(!Array.isArray(plan.lanes)||plan.lanes.length<1||plan.lanes.length>41||!Array.isArray(plan.sections)||plan.sections.length!==10||!Number.isInteger(plan.concurrency)||plan.concurrency<1||plan.concurrency>6||!Number.isInteger(plan.maxBytes)||plan.maxBytes<1024||plan.maxBytes>500000)throw Error('invalid_streaming_plan');
 const requested=plan.requestedSections||plan.sections;
 if(!Array.isArray(requested)||requested.some(key=>!plan.sections.includes(key))||(targets?.length&&(requested.length!==new Set(targets).size||targets.some(key=>!requested.includes(key)))))throw Error('invalid_streaming_scope');
 const ids=new Set();for(const lane of plan.lanes){if(!/^[a-zA-Z]+:\d{2}:[a-f0-9]{12}$/.test(lane.laneId||'')||ids.has(lane.laneId)||!requested.includes(lane.sectionKey))throw Error('invalid_streaming_lane');ids.add(lane.laneId);}
 const now=Date.now(),results=[];let next=0;
 await Promise.all(Array.from({length:Math.min(plan.concurrency,plan.lanes.length)},async()=>{
  while(next<plan.lanes.length){
   signal?.throwIfAborted();const lane=plan.lanes[next++];const started=Date.now();
   try{
    const r=await read('feed/'+encodeURIComponent(lane.laneId)+(targets?.length?'?'+new URLSearchParams({sections:targets.join(',')}):''));if(!r.ok)throw Error('feed_http_'+r.status);
    const parsed=await parseBrowserLiveFeed(await readResponseTextWithLimit(r,plan.maxBytes),lane,now);
    results.push({lane,disposition:parsed.items.length?'OK':'EMPTY',items:parsed.items,httpStatus:r.status,errorCode:null,diagnostics:parsed.diagnostics,durationMs:Date.now()-started});
   }catch(error){signal?.throwIfAborted();results.push({lane,disposition:'HTTP_ERROR',items:[],httpStatus:null,errorCode:error.message,diagnostics:{},durationMs:Date.now()-started});}
  }
 }));
 return assembleBrowserLivePublication(results,now,plan.requestedSections||plan.sections,plan.lanes);
}
