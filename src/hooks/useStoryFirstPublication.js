import {subscribeVisiblePublicationRefresh} from '../utils/visiblePublicationRefresh.js';
import {useCallback,useEffect,useState} from 'react';
import {newestPublication,recordPublicationDelivery,sharedPublicationBase,publicationCommitForUrl} from '../utils/sharedPublication.js';
import {publicationUrls} from '../utils/publicationUrls.js';
import {currentPublicationEdition} from '../utils/publicationEdition.js';
import {markPublicationValueApplied} from '../utils/publicationClocks.js';
import {readPublishedSnapshot} from '../utils/publishedSnapshotFetch.js';
import {safeGetJson,safeSetJson} from '../data/safeStorage.js';
import {isStoryFirstManifest,validEditionIntegrity} from '../services/insightStoryFirstPublication.js';
import {validEditionStatus,editionStatusClock,compareEditionStatus,reportedTransportCommit} from '../services/newsIntelligence/editionFreshness.mjs';
import rankPolicy from '../../config/insight_ranked_briefing.json';
const ROOT='/newsdata/insight_story_first/';
const MANIFEST_KEY='nw.insight.story-first.manifest.v1';
const DETAIL_KEY='nw.insight.story-first.details.v2';
const deliveryReceipts=new WeakMap();
const manifestDigests=new WeakMap();
function validReaderManifest(value){
 if(!isStoryFirstManifest(value)||(!value.stories.length&&!validEditionIntegrity(value)))return false;
 if(value.reviewedRankedPreview===undefined)return true;
 const host=globalThis.location?.hostname;
 return ['localhost','127.0.0.1','[::1]'].includes(host)&&
  value.reviewedRankedPreview?.version===1&&value.reviewedRankedPreview.published===false&&
  [undefined,'display-boundary'].includes(value.reviewedRankedPreview.projection)&&
  Number.isSafeInteger(value.reviewedRankedPreview.observedAt)&&value.reviewedRankedPreview.observedAt>value.referenceMs;
}
let inMemory=null,manifestRead=false,detailMemory=null;
let pendingDetailWrite=false,pendingManifestWrite=false;
// Coalesce synchronous storage work off the reader's immediate paint path.
function persistManifest(){
 if(pendingManifestWrite)return;pendingManifestWrite=true;
 const write=()=>{pendingManifestWrite=false;if(inMemory)safeSetJson(MANIFEST_KEY,inMemory);};
 if(typeof globalThis.requestIdleCallback==='function')globalThis.requestIdleCallback(write);else setTimeout(write,0);
}
// Keep synchronous JSON serialization/storage off the immediate story-selection path.
function persistDetails(){
 if(pendingDetailWrite)return;pendingDetailWrite=true;
 const write=()=>{pendingDetailWrite=false;if(detailMemory!==null)safeSetJson(DETAIL_KEY,detailMemory);};
 if(typeof globalThis.requestIdleCallback==='function')globalThis.requestIdleCallback(write);else setTimeout(write,0);
}
function cachedManifest(){if(!manifestRead){manifestRead=true;const value=safeGetJson(MANIFEST_KEY);inMemory=validReaderManifest(value)?value:null;}return inMemory;}
function detailList(){if(detailMemory===null){const value=safeGetJson(DETAIL_KEY,[]);detailMemory=Array.isArray(value)?value:[];}return detailMemory;}
async function request(name,signal,immutable,validate){
 let error=null;
 const urls=publicationUrls(ROOT+name,{localFirst:immutable});
 const timeout=rankPolicy.editionIntegrity.readerRequestTimeoutMs;
 const boundedSignal=()=>AbortSignal.any([signal,AbortSignal.timeout(timeout)]);
 const transport=new WeakMap();
 const decode=async response=>{
  let digest=null;
  const expected=immutable?/^(?:detail|candidates)-([a-f0-9]{64})\.json$/u.exec(name)?.[1]:null;
  if(immutable&&!expected)throw Error('Unversioned immutable publication');
  const value=await readPublishedSnapshot(response,2000000,{expectedSha256:expected,onDigest:name.startsWith('manifest')?d=>{digest=d;}:null});
  if(name.startsWith('manifest')&&value&&typeof value==='object'){
   if(digest)manifestDigests.set(value,digest);
   const receipt=reportedTransportCommit(response.headers,value,Date.now());if(receipt)transport.set(value,receipt);
  }
  return value;};
 const receive=(value,url,committedAt=null,deliveredAt=Date.now())=>{
  const reported=transport.get(value);
  if(name==='manifest.json'||name==='status.json')deliveryReceipts.set(value,{url,committedAt:committedAt??reported?.committedAt??null,deliveredAt,...(reported?{reportedRevision:reported.revision}:{} )});
  return value;
 };
 const base=sharedPublicationBase(),edition=currentPublicationEdition(base);
 // Mutable pointers must not prefer a valid but older bundled edition.
 if(!immutable&&urls.length>1){
  const result=await newestPublication(urls,async url=>{
    const value=await decode(await fetch(url,{signal:boundedSignal(),credentials:'omit',cache:'no-store'}));
    return validate(value)?value:null;
  },value=>name==='status.json'?(editionStatusClock(value)||1):value.referenceMs,{signal,tieBreak:name==='status.json'?compareEditionStatus:(a,b)=>(a.editionIntegrity?.decisionAt??0)-(b.editionIntegrity?.decisionAt??0)});
  if(result)return receive(result.value,result.url,result.editionCommittedAt,result.deliveredAt);
  throw Error('No eligible story publication: '+name);
 }
 for(const url of urls){
  try{
   const value=await decode(await fetch(url,{signal:boundedSignal(),credentials:'omit',cache:immutable?'force-cache':'no-cache'}));
   if(!validate(value))throw Error('Invalid story publication: '+name);
   if(name==='manifest.json')recordPublicationDelivery(ROOT.slice(1)+name,value,url,Date.now(),publicationCommitForUrl(url,base,edition));
   return receive(value,url,publicationCommitForUrl(url,base,edition));
  }
  catch(e){if(signal.aborted)throw e;error=e;}
 }
 throw error||Error('No publication source');
}
export function useStoryFirstPublication(){
 const [state,setState]=useState(()=>{const manifest=cachedManifest();return {manifest,loading:!manifest,cached:Boolean(manifest),error:null,observedAt:Date.now(),readerDigest:null};});
 const [revision,setRevision]=useState(0);
 const [previousRequested,setPreviousRequested]=useState(false);
 const [status,setStatus]=useState(null);
 const [statusObservedAt,setStatusObservedAt]=useState(0);
 const refresh=useCallback(()=>{setPreviousRequested(false);setRevision(r=>r+1);},[]);
 const openPrevious=useCallback(()=>{setPreviousRequested(true);setRevision(r=>r+1);},[]);
 useEffect(()=>{
  if(previousRequested)return;
  const refreshVisible=()=>{if(document.visibilityState!=='hidden')setRevision(r=>r+1);};
  const unsubscribe=subscribeVisiblePublicationRefresh(['newsdata/insight_story_first/manifest.json','newsdata/insight_story_first/status.json'],()=>setRevision(r=>r+1));
  const minutes=rankPolicy.editionIntegrity?.readerPollMinutes;
  const interval=Number.isFinite(minutes)&&minutes>0
   ?setInterval(refreshVisible,minutes*60_000):null;
  if(interval!==null)document.addEventListener('visibilitychange',refreshVisible);
  return()=>{unsubscribe();if(interval!==null){clearInterval(interval);document.removeEventListener('visibilitychange',refreshVisible);}};
 },[previousRequested,revision]);
 useEffect(()=>{
  const controller=new AbortController();
  // Probe the separately published stage receipt even when manifest fetch fails.
  if(!previousRequested)request('status.json',controller.signal,false,validEditionStatus)
    .then(value=>{if(!controller.signal.aborted){setStatus(old=>!old||compareEditionStatus(value,old)>=0?value:old);setStatusObservedAt(Date.now());}})
    .catch(()=>{if(!controller.signal.aborted){setStatus(null);}});
  const valid=validReaderManifest;
  const load=async()=>{
   if(previousRequested)return {value:await request('manifest.previous.json',controller.signal,false,valid),previous:true,error:null};
   try{return {value:await request('manifest.json',controller.signal,false,valid),previous:false,error:null};}
   catch(error){
    if(controller.signal.aborted||cachedManifest())throw error;
    return {value:await request('manifest.previous.json',controller.signal,false,valid),previous:true,error:error.message};
   }
  };
  load().then(({value,previous,error})=>{
   if(controller.signal.aborted)return;
   const observedAt=Date.now();
   const current=cachedManifest();
   const older=Boolean(current&&(current.referenceMs>value.referenceMs||current.referenceMs===value.referenceMs&&(current.editionIntegrity?.decisionAt??0)>(value.editionIntegrity?.decisionAt??0)||current.stories.length&&!value.stories.length&&!validEditionIntegrity(value)));
   const identical=Boolean(current&&JSON.stringify(current)===JSON.stringify(value));
   const newest=previousRequested?value:older||identical?current:value;
   if(!older&&identical&&manifestDigests.has(value))manifestDigests.set(current,manifestDigests.get(value));
   // An explicit historical view must not overwrite the newest cache.
   if(!previousRequested){inMemory=newest;if(current!==newest)persistManifest();}
   // Keep the same manifest object when an unchanged network publication
   // arrives, avoiding rebuilding the ranked edition and open timeline.
   setState({manifest:newest,loading:false,cached:older||previous,previous,error,observedAt,delivery:older||previous?null:deliveryReceipts.get(value)??null,readerDigest:manifestDigests.get(newest)??null});
  }).catch(error=>{
   if(!controller.signal.aborted){const observedAt=Date.now();setState(old=>{const manifest=previousRequested?old.manifest:cachedManifest()||old.manifest;return {...old,manifest,loading:false,cached:Boolean(manifest),previous:previousRequested?old.previous:old.previous&&manifest===old.manifest,error:error.message,observedAt,readerDigest:manifestDigests.get(manifest)??null};});}
  });
  return()=>controller.abort();
 },[revision,previousRequested]);
 useEffect(()=>{if(!previousRequested&&state.manifest)markPublicationValueApplied(state.manifest);},[state.manifest,previousRequested]);
 return {...state,status,statusObservedAt,statusDelivery:status?deliveryReceipts.get(status)??null:null,refresh,openPrevious};
}
function validDetail(value,story){return Boolean(story&&value?.id===story.id&&Array.isArray(value.days)&&value.days.every(day=>typeof day.day==='string'&&Array.isArray(day.angles)&&day.angles.every(a=>typeof a.label==='string'&&Array.isArray(a.contributions)&&a.contributions.every(c=>typeof c.text==='string'&&Array.isArray(c.sources)&&c.sources.every(s=>typeof s.url==='string'&&Number.isFinite(s.publishedAt))))));}
// Immutable detail objects are checked once per file and story identity.
const validatedDetails=new WeakMap();
function checkedDetail(value,story){if(!value||typeof value!=='object'||!story)return false;const k=story.detail+'\\n'+story.id;const prior=validatedDetails.get(value);if(prior?.key===k)return prior.valid;const valid=validDetail(value,story);validatedDetails.set(value,{key:k,valid});return valid;}
function readCachedDetail(story){if(!story)return null;const match=detailList().find(r=>r.file===story.detail);return checkedDetail(match?.value,story)?match.value:null;}
export function useStoryFirstDetail(story){
 const [state,setState]=useState(null);
 const [retryVersion,setRetryVersion]=useState(0);
 const retry=useCallback(()=>{setState(null);setRetryVersion(x=>x+1);},[]);
 const file=story?.detail,id=story?.id;
 useEffect(()=>{
  if(!file||!id)return;
  const requested={detail:file,id};
  const controller=new AbortController();
  const cached=readCachedDetail(requested);
  if(cached){/* already returned synchronously below; no redundant render */}
  else request(file,controller.signal,true,value=>checkedDetail(value,requested)).then(value=>{
   if(controller.signal.aborted)return;
   const next=[{file,value},...detailList().filter(row=>row.file!==file)].slice(0,rankPolicy.storyLimit);
   detailMemory=next;persistDetails();
   setState({file,value,error:null});
  }).catch(error=>{if(!controller.signal.aborted)setState({file,value:null,error:error.message});});
  return()=>controller.abort();
 },[file,id,retryVersion]);
 // No selected story is a normal mobile list state, not a detail error.
 const active=Boolean(file&&id&&state?.file===file);
 const cached=file&&id?(active&&state.value?state.value:readCachedDetail(story)):null;
 const error=active&&!cached?state.error:null;
 return {detail:cached,retry,error,loading:Boolean(file&&id&&!cached&&!error)};
}
