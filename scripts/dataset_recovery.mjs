// Recovery control plane: run history is attempt evidence, not data freshness.
import {appendFile,readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {insightReceipt} from './pages_data_release.mjs';
import {decide} from '../src/services/datasetRecoveryDecision.js';
export {decide};
// Allows for a small difference between this clock and GitHub's.
const MARGIN_MS=30000;
export const readPolicy=async()=>JSON.parse(await readFile(new URL('../config/dataset_recovery.json',import.meta.url),'utf8'));
const stamp=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:typeof v==='string'?Date.parse(v):NaN;
export async function snapshotStamps(spec,root=process.cwd()){
 return Promise.all(spec.snapshots.map(async ([file,field,contract])=>{
   try{
     if(contract==='story-first'){
       const receipt=await insightReceipt(join(root,'public'));
       return receipt.status==='available'?stamp(receipt.referenceMs):NaN;
     }
     const data=JSON.parse(await readFile(join(root,file),'utf8'));return stamp(data[field]);
   }
   catch{return NaN;}
 }));
}
export async function recover({repo,token,apply,mirrorEnabled,policy,now=Date.now(),root=process.cwd()}){
 if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)||!token)throw Error('GitHub authorization required');
 const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
 const api=(path,options={})=>fetch('https://api.github.com/repos/'+repo+path,{...options,headers:{...headers,...options.headers},signal:AbortSignal.timeout(20000)});
 const outcomes=[];
 for(const spec of policy.producers){
   if(spec.optional==='mirror'&&!mirrorEnabled){outcomes.push({workflow:spec.workflow,reason:'not_configured',dispatch:false});continue;}
   try{
     const path='/actions/workflows/'+encodeURIComponent(spec.workflow);
     const response=await api(path+'/runs?branch=main&per_page='+policy.lookbackRuns);
     if(!response.ok)throw Error('history HTTP '+response.status);
     const data=await response.json();
     const decision=decide(spec,data.workflow_runs,await snapshotStamps(spec,root),{repo,now,policy});
     let outcome={workflow:spec.workflow,...decision,requested:false};
     if(decision.dispatch&&apply){
       // Only a fresh dispatch against Main, never a rerun of an old checkout.
       const sent=await api(path+'/dispatches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref:'main'})});
       if(!sent.ok)throw Error('dispatch HTTP '+sent.status);
       outcome.requested=true;
     }
     outcomes.push(outcome);
   }catch(e){outcomes.push({workflow:spec.workflow,reason:'recovery_request_failed',error:String(e.message),dispatch:false});}
 }
 return outcomes;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const policy=await readPolicy(),since=new Date(Date.now()-MARGIN_MS).toISOString();
 const rows=await recover({repo:process.env.GITHUB_REPOSITORY,token:process.env.GH_TOKEN,apply:process.argv.includes('--apply'),mirrorEnabled:process.env.MIRROR_ENABLED==='true',policy});
 console.log(JSON.stringify(rows,null,2));
 const started=rows.filter(row=>row.requested).map(row=>row.workflow);
 if(started.length&&process.env.GITHUB_ENV)await appendFile(process.env.GITHUB_ENV,`RECOVERY_STARTED=${started.join(',')}\nRECOVERY_SINCE=${since}\n`);
 for(const row of rows)if(row.reason==='recovery_request_failed'||row.reason==='history_unavailable'||row.stale&&!row.requested)console.log('::warning::'+row.workflow+' '+row.reason);
}
