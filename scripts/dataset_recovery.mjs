// Recovery control plane: run history is attempt evidence, not data freshness.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {insightReceipt} from './pages_data_release.mjs';
const MIN=60000;
export const readPolicy=async()=>JSON.parse(await readFile(new URL('../config/dataset_recovery.json',import.meta.url),'utf8'));
const stamp=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:typeof v==='string'?Date.parse(v):NaN;
const directEvents=new Set(['schedule','workflow_dispatch']);
const directAttempt=(r,spec)=>directEvents.has(r.event)||(spec.workflow==='insight_refresh.yml'&&r.event==='push');
function trusted(r,repo,spec){
 return r?.head_branch==='main'&&r.head_repository?.full_name?.toLowerCase()===repo.toLowerCase()&&
 (directAttempt(r,spec)||(spec.workflow==='sections_snapshot_recovery.yml'&&r.event==='workflow_run'));
}
export function decide(spec,runs,stamps,{repo,now,policy,enabled=true}){
 if(!enabled)return {dispatch:false,reason:'not_configured'};
 if(!Array.isArray(runs))return {dispatch:false,reason:'history_unavailable'};
 const usable=runs.filter(r=>trusted(r,repo,spec));
 if(usable.some(r=>r.status!=='completed'))return {dispatch:false,reason:'active_run'};
 const recent=usable.filter(r=>directAttempt(r,spec)).map(r=>({r,at:stamp(r.updated_at)}))
   .filter(x=>Number.isFinite(x.at)).sort((a,b)=>b.at-a.at);
 const latest=recent[0],age=latest?now-latest.at:Infinity;
 const valid=stamps.length===spec.snapshots.length&&stamps.every(t=>Number.isFinite(t)&&t>0&&t<=now+policy.clockSkewMinutes*MIN);
 const stale=!valid||stamps.some(t=>now-t>=spec.staleMinutes*MIN);
 if(latest&&age< -policy.clockSkewMinutes*MIN)return {dispatch:false,reason:'future_run_timestamp'};
 const failed=latest&&latest.r.conclusion!=='success';
 // A successful workflow is not proof of fresh content. Do not hammer an
 // unavailable upstream; after success, wait one normal acquisition interval.
 if(failed&&age>=Math.min(policy.failureCooldownMinutes,spec.intervalMinutes)*MIN)
   return {dispatch:true,reason:'failed_attempt_reacquire',stale};
 if(failed)return {dispatch:false,reason:'failure_cooldown',stale};
 if(stale&&age>=spec.intervalMinutes*MIN)return {dispatch:true,reason:valid?'snapshot_overdue':'snapshot_missing_or_invalid',stale};
 if(stale)return {dispatch:false,reason:'stale_after_recent_attempt',stale};
 return {dispatch:false,reason:'snapshot_recent',stale:false};
}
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
 const policy=await readPolicy();
 const rows=await recover({repo:process.env.GITHUB_REPOSITORY,token:process.env.GH_TOKEN,apply:process.argv.includes('--apply'),mirrorEnabled:process.env.MIRROR_ENABLED==='true',policy});
 console.log(JSON.stringify(rows,null,2));
 for(const row of rows)if(row.reason==='recovery_request_failed'||row.reason==='history_unavailable'||row.stale&&!row.requested)console.log('::warning::'+row.workflow+' '+row.reason);
}
