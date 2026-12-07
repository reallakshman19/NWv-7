import {normalizeReceipt} from './contracts.js';
import {eventMatches,normalizeHistoryQuery} from './historyIndex.js';
const API='https://api.github.com',MAX_BYTES=512*1024,MAX_RECEIPTS=100;
const PRODUCER_ROOT='https://raw.githubusercontent.com/';
const repoPattern=/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
export function validRepository(repo){return typeof repo==='string'&&repoPattern.test(repo)&&!repo.split('/').some(x=>x==='.'||x==='..');}
const utf8=s=>new TextEncoder().encode(s);
function base64(bytes){let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out);}
async function sha256(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');}
async function readBounded(response,max=MAX_BYTES){
 if(Number(response.headers.get('content-length'))>max)throw Error('GITHUB_RESPONSE_LIMIT');
 const reader=response.body?.getReader();if(!reader)throw Error('GITHUB_RESPONSE_UNAVAILABLE');
 const decoder=new TextDecoder();let count=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>max)throw Error('GITHUB_RESPONSE_LIMIT');text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
function errorFor(status){return status===401?'GITHUB_AUTH_REQUIRED':status===403||status===429?'GITHUB_PERMISSION_OR_RATE_LIMIT':status===404?'GITHUB_HISTORY_NOT_FOUND':status===409||status===422?'GITHUB_CONFLICT':'GITHUB_UNAVAILABLE';}
const validTransitionId=x=>typeof x==='string'&&/^[A-Za-z0-9_.:|-]{1,400}$/.test(x);
function sanitizeTransitions(rows,events){
 const ids=new Set(events.map(e=>e.eventId)),out=[];
 for(const t of Array.isArray(rows)?rows.slice(0,MAX_RECEIPTS):[]){
   if(!ids.has(t?.eventId)||!validTransitionId(t.incidentId)||!validTransitionId(t.operationKey)||!Number.isFinite(t.observedAt)||!['active','recovered'].includes(t.state)||!['detected','observed','recovered'].includes(t.transition))continue;
   out.push({incidentId:t.incidentId,eventId:t.eventId,operationKey:t.operationKey,observedAt:t.observedAt,state:t.state,transition:t.transition,...(validTransitionId(t.previousIncidentId)&&validTransitionId(t.lineageId)?{previousIncidentId:t.previousIncidentId,lineageId:t.lineageId}:{})});
 }
 return out;
}
export function createGitHubHistory({fetcher=globalThis.fetch}={}){
 let connection=null,connectionEpoch=0;
 async function call(path,{signal,method='GET',body,raw=false,allowMissing=false,repo=connection?.repo,token=connection?.token}={}){
   if(!validRepository(repo)||typeof token!=='string'||!token)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
   const response=await fetcher(API+'/repos/'+repo+path,{method,signal,credentials:'omit',cache:'no-store',redirect:'error',headers:{Authorization:'Bearer '+token,Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   if(allowMissing&&response.status===404)return null;
   if(!response.ok)throw Error(errorFor(response.status));
   return readBounded(response,raw?MAX_BYTES:2*MAX_BYTES);
 }
 async function connect({repo,token},signal){
   if(!validRepository(repo)||typeof token!=='string'||token.length<10||token.length>512)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
   const epoch=++connectionEpoch;const meta=await call('',{repo,token,signal});
   if(signal?.aborted||epoch!==connectionEpoch)throw Error('GITHUB_DEFERRED');
   if(meta.private!==true||!meta.default_branch)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
   connection={repo,token,branch:meta.default_branch,repositoryId:Number.isSafeInteger(meta.id)?meta.id:null};return status();
 }
 function status(){return {connected:!!connection,repo:connection?.repo??null,branch:connection?.branch??null,repositoryId:connection?.repositoryId??null};}
 function disconnect(){connectionEpoch++;connection=null;return status();}
 function ensureTarget(target,signal){if(signal?.aborted||connection!==target)throw Error('GITHUB_DEFERRED');}
 async function verifyPrivate(signal,target=connection){ensureTarget(target,signal);const meta=await call('',{signal,repo:target?.repo,token:target?.token});ensureTarget(target,signal);if(meta.private!==true)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');if(target.repositoryId!==null&&meta.id!==target.repositoryId)throw Error('GITHUB_TARGET_CHANGED');}
 // Each phase may be independently scheduled under a renewed idle grant.
 // The default direct runner preserves existing non-worker callers/tests.
 async function publish(events,signal,transitions=[],onCommitted=()=>{},options={}){
   const target=connection;if(!target)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
   const access={repo:target.repo,token:target.token};
   const cpu=options.cpu||((fn)=>fn()),network=options.network||((fn)=>fn(signal));
   const guard=()=>ensureTarget(target,signal);
   const prepared=options.prepared||await cpu(()=>{
     guard();
     if(!events.length||events.length>MAX_RECEIPTS)throw Error('GITHUB_BATCH_LIMIT');
     const receipts=events.map(e=>normalizeReceipt(e,e));
     if(receipts.some(e=>!Number.isFinite(e.observedAt)||!Number.isFinite(e.sequence)||e.eventId==='unknown'))throw Error('GITHUB_HISTORY_FORMAT');
     const day=new Date(receipts[0].observedAt).toISOString().slice(0,10);
     if(receipts.some(e=>new Date(e.observedAt).toISOString().slice(0,10)!==day))throw Error('GITHUB_BATCH_DATE_MISMATCH');
     const bytes=utf8(JSON.stringify({version:1,kind:'browser-observations',events:receipts,transitions:sanitizeTransitions(transitions,receipts)}));
     if(bytes.length>MAX_BYTES)throw Error('GITHUB_BATCH_LIMIT');
     return {day,bytes,eventIds:receipts.map(e=>e.eventId)};
   });
   guard();
   const hash=prepared.hash||await cpu(()=>sha256(prepared.bytes));
   prepared.hash=hash;
   options.onPrepared?.(prepared);
   const path='/contents/observations/'+prepared.day.replaceAll('-','/')+'/'+hash+'.json',ref='?ref='+encodeURIComponent(target.branch);
   const committed={id:hash,day:prepared.day,count:prepared.eventIds.length,eventIds:prepared.eventIds};
   const acknowledge=()=>{onCommitted(committed);return committed;};
   const readExisting=()=>network(async s=>{guard();await verifyPrivate(s,target);return call(path+ref,{...access,signal:s,raw:true,allowMissing:true});});
   const matches=existing=>cpu(async()=>!!existing&&await sha256(utf8(JSON.stringify(existing)))===hash);
   const existing=await readExisting();guard();
   if(existing){if(!await matches(existing))throw Error('GITHUB_CONTENT_CONFLICT');guard();return acknowledge();}
   const encoded=prepared.encoded||await cpu(()=>base64(prepared.bytes));
   prepared.encoded=encoded;options.onPrepared?.(prepared);
   try{
     return await network(async s=>{
       guard();await verifyPrivate(s,target);ensureTarget(target,s);
       options.onWriteAttempt?.(committed);
       await call(path,{...access,signal:s,method:'PUT',body:{message:'diagnostics: publish observation batch '+hash.slice(0,12),content:encoded,branch:target.branch}});
       // Confirmed remote success is a fact even if cancellation arrives now.
       return acknowledge();
     });
   }catch(error){
     if(error.message!=='GITHUB_CONFLICT')throw error;
     guard();const retry=await readExisting();
     if(!await matches(retry))throw error;
     guard();return acknowledge();
   }
 }
 async function list(day,signal){
   if(!dayPattern.test(day))throw Error('GITHUB_DATE_REQUIRED');
   const target=connection;if(!target)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
   await verifyPrivate(signal,target);const data=await call('/contents/observations/'+day.replaceAll('-','/')+'?ref='+encodeURIComponent(target.branch),{repo:target.repo,token:target.token,signal,allowMissing:true});
   ensureTarget(target,signal);if(data===null)return {files:[],truncated:false};
   if(!Array.isArray(data))throw Error('GITHUB_HISTORY_FORMAT');
   return {files:data.filter(x=>x.type==='file'&&/^[a-f0-9]{64}\.json$/.test(x.name)).map(x=>x.name).sort(),truncated:data.length>=1000};
 }
 async function read(day,name,signal){
   if(!dayPattern.test(day)||!/^[a-f0-9]{64}\.json$/.test(name))throw Error('GITHUB_HISTORY_PATH');
   const target=connection;if(!target)throw Error('GITHUB_PRIVATE_REPOSITORY_REQUIRED');
   await verifyPrivate(signal,target);const data=await call('/contents/observations/'+day.replaceAll('-','/')+'/'+name+'?ref='+encodeURIComponent(target.branch),{repo:target.repo,token:target.token,signal,raw:true});
   if(data.version!==1||data.kind!=='browser-observations'||!Array.isArray(data.events)||data.events.length>MAX_RECEIPTS||await sha256(utf8(JSON.stringify(data)))!==name.slice(0,-5))throw Error('GITHUB_HISTORY_FORMAT');
   ensureTarget(target,signal);const events=data.events.map(e=>normalizeReceipt(e,e));return {events,transitions:sanitizeTransitions(data.transitions,events)};
 }
 return {connect,disconnect,status,publish,list,read,connectionRevision:()=>connectionEpoch};
}
export async function readProducerHistory(repo,day,signal,fetcher=globalThis.fetch){
 if(!validRepository(repo))throw Error('GITHUB_PRODUCER_REPOSITORY_REQUIRED');
 const path=day?(dayPattern.test(day)?'/days/'+day+'.json':null):'/manifest.json';if(!path)throw Error('GITHUB_DATE_REQUIRED');
 const response=await fetcher(PRODUCER_ROOT+repo+'/observability-history'+path,{signal,cache:'no-store',credentials:'omit',redirect:'error'});
 if(!response.ok)throw Error(errorFor(response.status));const data=await readBounded(response);
 if(data.version!==1||data.kind!==(day?'producer-day':'producer-manifest'))throw Error('GITHUB_HISTORY_FORMAT');return data;
}
export function filterPublishedEvents(events,raw,transitions=[]){const q=normalizeHistoryQuery(raw),ids=q.dimension==='incident'?new Set(transitions.filter(t=>t.incidentId===q.value).map(t=>t.eventId)):null;return events.filter(e=>eventMatches(e,q)&&(!ids||ids.has(e.eventId)));}

// Name-based continuation is stable if newer content-addressed batches are
// inserted before the previous position. The directory is not a point-in-time
// snapshot; a fresh search is needed to see newly inserted earlier names.
export function pagePublishedFiles(files,after=null,limit=4){const names=[...new Set(files)].sort();const eligible=names.filter(n=>!after||n>after);const selected=eligible.slice(0,limit);return {files:selected,next:eligible.length>selected.length?selected.at(-1):null};}
