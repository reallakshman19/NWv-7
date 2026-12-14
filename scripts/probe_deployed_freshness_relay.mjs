// Actual HTTPS only. Read-only production endpoint verification; no dispatch or writes.
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {writeFile,mkdir} from 'node:fs/promises';
import {SHARED_PUBLICATION_PATHS} from '../src/utils/publicationPathRegistry.js';
import {validatePublicationEdition} from '../src/utils/publicationEdition.js';
import {parseLiveFeedText} from './sections-live/sectionsLiveAuthority.mjs';
import {isAuthorityStoryUsable} from '../src/adapters/sectionsSnapshotAuthority.js';
const base=new URL(process.env.FRESHNESS_RELAY_URL||'');
if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw Error('Supply FRESHNESS_RELAY_URL as an HTTPS Worker root');
base.pathname=base.pathname.replace(/\/?$/,'/');
const origin=process.env.FRESHNESS_APP_ORIGIN;
if(!origin||new URL(origin).origin!==origin)throw Error('Supply the actual app Origin');
const timeout=Number(process.env.FRESHNESS_PROBE_TIMEOUT_MS);
if(!Number.isInteger(timeout)||timeout<=0)throw Error('Supply explicit FRESHNESS_PROBE_TIMEOUT_MS');
const receipts=[];
async function read(path,customOrigin=origin,{maxBytes,method='GET'}={}){
 const start=performance.now();
 const response=await fetch(new URL(path,base),{method,signal:AbortSignal.timeout(timeout),redirect:'error',cache:'no-store',headers:{Origin:customOrigin}});
 const receipt={path,method,status:response.status,bytes:0,wallMs:null,cors:response.headers.get('access-control-allow-origin'),subrequests:response.headers.get('x-feed-subrequests'),cfRay:response.headers.get('cf-ray')};
 receipts.push(receipt);
 const reader=response.body?.getReader(),chunks=[];
 try{
  if(reader)while(true){
   const {done,value}=await reader.read();if(done)break;
   receipt.bytes+=value.byteLength;
   if(maxBytes!==undefined&&receipt.bytes>maxBytes){await reader.cancel().catch(()=>{});throw Error('response exceeds declared byte budget: '+path);}
   chunks.push(Buffer.from(value));
  }
  const bytes=Buffer.concat(chunks);
  return {response,bytes,receipt,json:()=>JSON.parse(bytes.toString('utf8'))};
 }catch(error){receipt.error=error.message;throw error;}
 finally{receipt.wallMs=performance.now()-start;reader?.releaseLock();}
}
const attempt=async(name,action)=>{try{return {name,ok:true,...await action()}}catch(error){return {name,ok:false,error:error.message}}};
const requireFact=(value,message)=>{if(!value)throw Error(message);};
let manifest;
const checks=[];
checks.push(await attempt('manifest',async()=>{const r=await read('publication-manifest.json');requireFact(r.response.ok&&r.receipt.cors===origin,'manifest HTTP/CORS');manifest=r.json();requireFact(validatePublicationEdition(manifest),'incomplete manifest');return {revision:manifest.revision,paths:Object.keys(manifest.files).length};}));
if(manifest&&validatePublicationEdition(manifest))for(const path of SHARED_PUBLICATION_PATHS){
 checks.push(await attempt(path,async()=>{const r=await read('edition/'+manifest.revision+'/'+path,origin,{maxBytes:manifest.files[path].size});requireFact(r.response.ok&&r.receipt.cors===origin,'immutable HTTP/CORS');const sha=createHash('sha1').update('blob '+r.bytes.length+'\0').update(r.bytes).digest('hex');requireFact(sha===manifest.files[path].blob&&r.bytes.length===manifest.files[path].size,'Git blob identity mismatch');r.json();return {sha,bytes:r.bytes.length};}));
}
checks.push(await attempt('non-public path',async()=>{const r=await read('newsdata/secret.json');requireFact(r.response.status===404,'non-public path accepted');return {status:r.response.status};}));
checks.push(await attempt('unapproved browser origin',async()=>{const r=await read('publication-manifest.json','https://unapproved-origin.invalid');requireFact(r.response.status===403,'unexpected CORS allow');return {status:r.response.status};}));
checks.push(await attempt('unsupported manifest method',async()=>{const r=await read('publication-manifest.json',origin,{method:'POST'});requireFact(r.response.status===405,'unsupported method accepted');return {status:r.response.status};}));
const scopes=String(process.env.FRESHNESS_PROBE_SCOPES||'').split(';').filter(Boolean);
for(const scope of scopes){
 const query=scope==='all'?'':'?'+new URLSearchParams({sections:scope});
 checks.push(await attempt('stream:'+scope,async()=>{
  const p=await read('live/plan'+query);requireFact(p.response.ok&&p.receipt.cors===origin,'plan unavailable');const plan=p.json();requireFact(plan.lanes?.length>0,'no lanes');
  if(scope!=='all')requireFact(plan.lanes.every(lane=>scope.split(',').includes(lane.sectionKey)),'out-of-scope lane');
  requireFact(Number.isInteger(plan.concurrency)&&plan.concurrency>=1&&plan.concurrency<=6,'invalid plan concurrency');
  requireFact(Number.isInteger(plan.maxBytes)&&plan.maxBytes>=1024&&plan.maxBytes<=500000,'invalid byte limit');
  const now=Date.now(),started=performance.now(),outcomes=[],violations=[];let next=0;
  await Promise.all(Array.from({length:Math.min(plan.concurrency,plan.lanes.length)},async()=>{
   while(next<plan.lanes.length){
    const lane=plan.lanes[next++];
    try{
     const r=await read('live/feed/'+encodeURIComponent(lane.laneId)+query,origin,{maxBytes:plan.maxBytes});
     const raw=r.receipt.subrequests,n=typeof raw==='string'&&/^(?:0|[1-9]\d*)$/.test(raw)?Number(raw):null;
     if(!Number.isInteger(n)||n<0||n>6)violations.push(lane.laneId+': invalid or unknown subrequest receipt');
     if(r.receipt.cors!==origin)violations.push(lane.laneId+': CORS mismatch');
     if(r.response.ok&&r.bytes.length>plan.maxBytes)violations.push(lane.laneId+': feed exceeded byte budget');
     let usable=0,parsed=0;
     if(r.response.ok&&r.bytes.length<=plan.maxBytes){
      const value=parseLiveFeedText(r.bytes.toString('utf8'),lane,now);
      parsed=value.items.length;usable=value.items.filter(item=>isAuthorityStoryUsable(item,lane.sectionKey,now)).length;
     }
     outcomes.push({lane:lane.laneId,status:r.response.status,subrequests:Number.isInteger(n)?n:null,parsed,usable});
    }catch(error){outcomes.push({lane:lane.laneId,error:error.message,subrequests:null,parsed:0,usable:0});violations.push(lane.laneId+': missing complete transport receipt');}
   }
  }));
  const successful=outcomes.filter(row=>row.usable>0).length,unknown=outcomes.filter(row=>row.subrequests===null).length;
  return {ok:violations.length===0&&successful>0,selected:plan.lanes.length,successful,subrequests:outcomes.reduce((n,row)=>n+(row.subrequests||0),0),unknownSubrequestReceipts:unknown,workerInvocations:plan.lanes.length+1,wallMs:performance.now()-started,concurrency:plan.concurrency,violations,outcomes};
 }));
}
const result={scope:'deployed HTTP transport, not provider CPU, not actual UI or recovery proof',at:new Date().toISOString(),checks,receipts};
await mkdir('artifacts/freshness-relay',{recursive:true});await writeFile('artifacts/freshness-relay/deployed-probe.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));if(checks.some(c=>!c.ok))process.exitCode=1;
