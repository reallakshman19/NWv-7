// Actual HTTPS only. Read-only production endpoint verification; no dispatch or writes.
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {writeFile,mkdir} from 'node:fs/promises';
import {SHARED_PUBLICATION_PATHS} from '../src/utils/publicationPathRegistry.js';
import {validatePublicationEdition} from '../src/utils/publicationEdition.js';
const base=new URL(process.env.FRESHNESS_RELAY_URL||'');
if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw Error('Supply FRESHNESS_RELAY_URL as an HTTPS Worker root');
base.pathname=base.pathname.replace(/\/?$/,'/');
const origin=process.env.FRESHNESS_APP_ORIGIN;
if(!origin||new URL(origin).origin!==origin)throw Error('Supply the actual app Origin');
const timeout=Number(process.env.FRESHNESS_PROBE_TIMEOUT_MS);
if(!Number.isInteger(timeout)||timeout<=0)throw Error('Supply explicit FRESHNESS_PROBE_TIMEOUT_MS');
const receipts=[];
async function read(path,customOrigin=origin){
 const start=performance.now();
 const response=await fetch(new URL(path,base),{signal:AbortSignal.timeout(timeout),redirect:'error',cache:'no-store',headers:{Origin:customOrigin}});
 const bytes=Buffer.from(await response.arrayBuffer());
 const receipt={path,status:response.status,bytes:bytes.length,wallMs:performance.now()-start,cors:response.headers.get('access-control-allow-origin'),subrequests:response.headers.get('x-feed-subrequests'),cfRay:response.headers.get('cf-ray')};
 receipts.push(receipt);
 return {response,bytes,receipt,json:()=>JSON.parse(bytes.toString('utf8'))};
}
const attempt=async(name,action)=>{try{return {name,ok:true,...await action()}}catch(error){return {name,ok:false,error:error.message}}};
const requireFact=(value,message)=>{if(!value)throw Error(message);};
let manifest;
const checks=[];
checks.push(await attempt('manifest',async()=>{const r=await read('publication-manifest.json');requireFact(r.response.ok&&r.receipt.cors===origin,'manifest HTTP/CORS');manifest=r.json();requireFact(validatePublicationEdition(manifest),'incomplete manifest');return {revision:manifest.revision,paths:Object.keys(manifest.files).length};}));
if(manifest&&validatePublicationEdition(manifest))for(const path of SHARED_PUBLICATION_PATHS){
 checks.push(await attempt(path,async()=>{const r=await read('edition/'+manifest.revision+'/'+path);requireFact(r.response.ok&&r.receipt.cors===origin,'immutable HTTP/CORS');const sha=createHash('sha1').update('blob '+r.bytes.length+'\0').update(r.bytes).digest('hex');requireFact(sha===manifest.files[path].blob&&r.bytes.length===manifest.files[path].size,'Git blob identity mismatch');r.json();return {sha,bytes:r.bytes.length};}));
}
checks.push(await attempt('non-public path',async()=>{const r=await read('newsdata/secret.json');requireFact(r.response.status===404,'non-public path accepted');return {status:r.response.status};}));
checks.push(await attempt('unapproved browser origin',async()=>{const r=await read('publication-manifest.json','https://unapproved-origin.invalid');requireFact(r.response.status===403,'unexpected CORS allow');return {status:r.response.status};}));
const scopes=String(process.env.FRESHNESS_PROBE_SCOPES||'').split(';').filter(Boolean);
for(const scope of scopes){
 const query=scope==='all'?'':'?'+new URLSearchParams({sections:scope});
 checks.push(await attempt('stream:'+scope,async()=>{
  const p=await read('live/plan'+query);requireFact(p.response.ok&&p.receipt.cors===origin,'plan unavailable');const plan=p.json();requireFact(plan.lanes?.length>0,'no lanes');
  if(scope!=='all')requireFact(plan.lanes.every(lane=>scope.split(',').includes(lane.sectionKey)),'out-of-scope lane');
  let successful=0,subrequests=0,unknown=0;const outcomes=[];
  for(const lane of plan.lanes){try{const r=await read('live/feed/'+encodeURIComponent(lane.laneId)+query);const n=r.receipt.subrequests;if(n===null)unknown++;else subrequests+=Number(n);if(r.response.ok){requireFact(r.bytes.length<=plan.maxBytes,'feed exceeded budget');successful++;}outcomes.push({lane:lane.laneId,status:r.response.status});}catch(error){outcomes.push({lane:lane.laneId,error:error.message});}}
  requireFact(successful>0,'all publisher streams failed');
  return {selected:plan.lanes.length,successful,subrequests,unknownSubrequestReceipts:unknown,workerInvocations:plan.lanes.length+1,outcomes};
 }));
}
const result={scope:'deployed HTTP transport, not provider CPU, not actual UI or recovery proof',at:new Date().toISOString(),checks,receipts};
await mkdir('artifacts/freshness-relay',{recursive:true});await writeFile('artifacts/freshness-relay/deployed-probe.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));if(checks.some(c=>!c.ok))process.exitCode=1;
