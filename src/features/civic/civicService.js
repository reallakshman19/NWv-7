import {sharedPublicationUrl,recordPublicationDelivery,sharedPublicationBase,publicationCommitForUrl} from '../../utils/sharedPublication.js';
import {publicationFingerprint,currentPublicationEdition} from '../../utils/publicationEdition.js';
import {publicationUrls} from '../../utils/publicationUrls.js';
import {civicUpdateRecords} from './civicPlannerLinks.js';
import {normalizeSourceStatus} from './civicFreshness.js';
import {normalizeRunReceipt,publishCivicObservation,beginCivicDelivery} from './civicObservability.js';
import {beginProviderAttempt,httpReceipt,exceptionReceipt} from '../../data/observability/providerReceipt.js';

// Independent per-city loader. No dependency on Retail, Weather or UpAhead caches.
const TTL=5*60_000;
const MAX_BYTES=2_000_000;
const safeUrl=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const str=(value,max=200)=>typeof value==='string'?value.slice(0,max):'';
export function normalizeSnapshot(raw,city){
 if(raw?.schemaVersion!==1||raw.cityId!==city.id||!Number.isFinite(raw.fetchedAt)||!Array.isArray(raw.items))throw Error('Civic update could not be read');
 const rows=new Map();
 for(const r of raw.items){
  if(!r||typeof r.id!=='string'||r.cityId!==city.id||!str(r.title))continue;
  const url=safeUrl(r.url);if(!url)continue;
  const impactWindows=(Array.isArray(r.impactWindows)?r.impactWindows:[]).filter(w=>Number.isFinite(w?.startAt)&&Number.isFinite(w.endAt)&&w.endAt>w.startAt).map(w=>({...w,areas:Array.isArray(w.areas)?w.areas.filter(a=>typeof a==='string'):[]}));
  const expiresAt=Number.isFinite(r.expiresAt)?r.expiresAt:raw.fetchedAt+36*3600000;
  const row={...r,url,city:city.name,timezone:city.timezone,description:str(r.description,3500),partialTiming:Array.isArray(r.partialTiming)?r.partialTiming.filter(x=>typeof x==='string').slice(0,12):[],areas:Array.isArray(r.areas)?r.areas.filter(a=>typeof a==='string'):[],impactWindows,expiresAt};
  const old=rows.get(row.id);if(!old||(row.lastSeenAt||0)>=(old.lastSeenAt||0))rows.set(row.id,row);
 }
 return {schemaVersion:1,cityId:city.id,city:city.name,fetchedAt:raw.fetchedAt,runReceipt:normalizeRunReceipt(raw.runReceipt,city,raw.fetchedAt),sourceStatus:normalizeSourceStatus(raw.sourceStatus),items:[...rows.values()],plannerUpdates:civicUpdateRecords(raw.plannerUpdates,[...rows.values()],city,raw.fetchedAt)};
}
export function visibleNotices(snapshot,now=Date.now()){
 return (snapshot?.items||[]).filter(r=>r.expiresAt>now).sort((a,b)=>(b.priority||0)-(a.priority||0)||(a.impactWindows[0]?.startAt||a.expiresAt)-(b.impactWindows[0]?.startAt||b.expiresAt)||a.id.localeCompare(b.id));
}
export function selectCities(cities,locations){
 const selected=new Set((locations||[]).map(x=>String(x).trim().toLowerCase()));
 return cities.filter(c=>selected.has(c.name.toLowerCase())||selected.has(c.id));
}
export function createCivicLoader({fetcher=globalThis.fetch,storage=()=>globalThis.localStorage,clock=Date.now,urls}={}){
 const memory=new Map(),pending=new Map(),last=new Map(),pendingVersions=new Map(),loadedVersions=new Map();
 const key=id=>'nw_civic_v2_'+id;
 function cached(city){
  if(memory.has(city.id))return memory.get(city.id);
  try{const raw=JSON.parse(storage()?.getItem(key(city.id))||'null');if(raw){const snap=normalizeSnapshot(raw,city);memory.set(city.id,snap);return snap;}}catch{/* Browser storage is optional; keep the in-memory snapshot. */}
  return null;
 }
 async function load(city,{force=false}={}){
  const path='data/civic/'+city.id+'.json',version=publicationFingerprint([path]);
  if(pending.has(city.id)){if(pendingVersions.get(city.id)===version)return pending.get(city.id);await pending.get(city.id);return load(city,{force:true});}
  const old=cached(city);
  if(!force&&old&&loadedVersions.get(city.id)===version&&last.has(city.id)&&clock()-last.get(city.id)<TTL)return {snapshot:old,error:null,fromCache:true};
  const run=(async()=>{
   const finishDelivery=beginCivicDelivery(city);
   let error='Civic refresh unavailable';
   const endpoints=urls(city);
   let candidate=null,candidateIndex=0,candidateCommit=null,candidateDelivered=null;
   const base=sharedPublicationBase(),edition=currentPublicationEdition(base);
   for(const [index,url] of endpoints.entries()){
    const finish=beginProviderAttempt({moduleId:'civic',providerId:'publication-endpoint-'+index,scopeId:city.id,traceId:finishDelivery.traceId,runId:finishDelivery.runId,parentSpanId:finishDelivery.spanId});
    try{
     const res=await fetcher(url,{cache:'no-cache',signal:AbortSignal.timeout(10000)});
     if(!res.ok){finish(httpReceipt(res.status));throw Error('HTTP '+res.status);}
     if(Number(res.headers?.get('content-length'))>MAX_BYTES)throw Error('Civic response too large');
     const text=await res.text();if(text.length>MAX_BYTES)throw Error('Civic response too large');
     const snap=normalizeSnapshot(JSON.parse(text),city);
     if(snap.fetchedAt>clock()+300000)throw Error('Future civic snapshot');
     if(old&&snap.fetchedAt<old.fetchedAt)throw Error('Older civic snapshot');
     finish({outcome:'success',usable:true,producerTimestamp:snap.fetchedAt,metrics:{httpStatus:res.status}});
     if(!candidate||snap.fetchedAt>candidate.fetchedAt){candidate=snap;candidateIndex=index;candidateCommit=publicationCommitForUrl(url,base,edition);candidateDelivered=clock();}
     // An older successful response from the raw route is not authoritative
     // simply because it was first in the list; also try the published copy.
     if((!sharedPublicationUrl('data/civic/'+city.id+'.json')&&clock()-snap.fetchedAt<=90*60_000)||index===endpoints.length-1)break;
    }catch(e){finish(exceptionReceipt(e));error=String(e.message||e);}
   }
   if(candidate){
    memory.set(city.id,candidate);last.set(city.id,clock());loadedVersions.set(city.id,version);
    recordPublicationDelivery(path,candidate,endpoints[candidateIndex],candidateDelivered,candidateCommit);
    try{storage()?.setItem(key(city.id),JSON.stringify(candidate));}catch{/* Browser storage is optional; keep the in-memory snapshot. */}
    const stale=clock()-candidate.fetchedAt>90*60_000;
    finishDelivery({outcome:stale||candidateIndex>0?'partial':'success',usable:true,producerTimestamp:candidate.fetchedAt,delivery:candidateIndex>0?'fallback':'primary',reasonCodes:stale?['FRESH-07']:candidateIndex>0?['REC-07']:[]});
    publishCivicObservation(candidate,clock());
    return {snapshot:candidate,error:null,fromCache:false};
   }
   finishDelivery({outcome:'failed',usable:old?true:false,delivery:old?'retained':'unknown',producerTimestamp:old?.fetchedAt,reasonCodes:['FEED-02']});
   if(old)publishCivicObservation(old,clock(),true);
   return {snapshot:old,error,fromCache:!!old};
  })();
  pending.set(city.id,run);pendingVersions.set(city.id,version);
  try{return await run;}finally{if(pending.get(city.id)===run){pending.delete(city.id);pendingVersions.delete(city.id);}}
 }
 return {load,cached};
}
export function civicUrls(city,{base='/'}={}){
 return publicationUrls('data/civic/'+city.id+'.json',{base});
}
export function civicPlannerItem(row){
 const windows=(row.impactWindows||[]).slice().sort((a,b)=>a.startAt-b.startAt);
 const first=windows[0];
 const exact=row.status!=='resolved'&&windows.length===1&&first.precision==='time';
 const dateParts=first?Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:row.timezone||'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(first.startAt).map(p=>[p.type,p.value])):null;
 const dateKey=dateParts?dateParts.year+'-'+dateParts.month+'-'+dateParts.day:null;
 // Planner accepts one interval only. Keep the original list attached, use
 // a day anchor for multi-window notices, and never turn gaps into closures.
 return {...row,occurrenceKey:'occ:'+row.id,category:row.kind==='weather'?'weather_alerts':'civic',type:'civic',link:row.url,location:row.city,summary:row.description,eventStartAt:exact?first.startAt:null,eventEndAt:exact?first.endAt:null,eventDateKey:dateKey,datePrecision:exact?'time':dateKey?'day':'unknown',dateConfidence:dateKey?'exact':'unknown',expiryAt:row.expiresAt,plannerEligible:true,sourceMode:'snapshot'};
}
