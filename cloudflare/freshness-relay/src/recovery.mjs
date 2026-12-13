import policy from '../../../config/dataset_recovery.json' with {type:'json'};
import {boundedInteger,requestBudget} from './requestBudget.mjs';
import {decide} from '../../../src/services/datasetRecoveryDecision.js';
import {readInsightRecoveryClock} from './insightRecovery.mjs';
// Recovery policy comes from the same reviewed registry as GitHub Actions.
// Do not use Git commit timestamps as acquisition clocks.
export function readRecoveryConfig(env){
 const repo=env.GITHUB_REPOSITORY,ref=env.GITHUB_REF;
 const maximum=Number(env.RECOVERY_MAX_DISPATCHES);
 if(!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo||'')||ref!=='main'||!Number.isInteger(maximum)||maximum<1||maximum>policy.producers.length)throw Error('invalid_recovery_configuration');
 const workflows=String(env.RECOVERY_WORKFLOWS||'').split(',').map(x=>x.trim()).filter(Boolean);
 if(!workflows.length||new Set(workflows).size!==workflows.length||workflows.some(w=>!policy.producers.some(p=>p.workflow===w&&!p.optional)))throw Error('invalid_recovery_workflows');
 return {repo,ref,maximum,specs:policy.producers.filter(p=>workflows.includes(p.workflow))};
}
function sourceClock(value,field){
 const raw=value?.[field];let n=typeof raw==='number'?raw:typeof raw==='string'?Date.parse(raw):NaN;
 return Number.isFinite(n)&&n>0?n:NaN;
}
export async function supervise(env,now=Date.now(),{apply=true}={}){
 const cfg=readRecoveryConfig(env);
 // The same production decision path can be exercised with read-only authorization.
 const token=apply?env.GITHUB_RECOVERY_TOKEN:env.GITHUB_RECOVERY_READ_TOKEN;
 if(!token)throw Error(apply?'recovery_token_missing':'recovery_read_token_missing');
 const root='https://api.github.com/repos/'+cfg.repo;
 const api=async(path,options={})=>{
  const response=await budget.fetch(root+path,{...options,redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'freshness-supervisor','Content-Type':'application/json'}});
  if(!response.ok)throw Error('github_http_'+response.status);
  return response.status===204?null:response.json();
 };
 const results=[];let dispatched=0;
 const budget=requestBudget(boundedInteger(env.RECOVERY_MAX_SUBREQUESTS,1,50,'recovery_budget'));
 let commit;
 try{commit=await api('/commits/'+cfg.ref);}catch(error){return cfg.specs.map(spec=>({workflow:spec.workflow,outcome:'unavailable',reason:error.message}));}
 for(const spec of cfg.specs){
  const readCost=1+spec.snapshots.reduce((n,[,,contract])=>n+(contract==='story-first'?5:1),0);
  if(budget.remaining-(!apply?dispatched:0)<readCost){results.push({workflow:spec.workflow,outcome:'subrequest_budget',remaining:budget.remaining});continue;}
  try{
   const path='/actions/workflows/'+encodeURIComponent(spec.workflow);
   const history=await api(path+'/runs?branch=main&per_page='+policy.lookbackRuns);
   const raw=file=>budget.fetch('https://raw.githubusercontent.com/'+cfg.repo+'/'+commit.sha+'/'+file,{redirect:'error',signal:AbortSignal.timeout(10000)});
   let insightClosure=null;
   const stamps=await Promise.all(spec.snapshots.map(async([file,field,contract])=>{
    if(contract==='story-first'){
     insightClosure=await readInsightRecoveryClock({api,raw,commit});
     return insightClosure.at;
    }
    try{
     const response=await raw(file);
     if(!response.ok)return NaN;
     return sourceClock(await response.json(),field);
    }catch{return NaN;}
   }));
   const decision=decide(spec,history.workflow_runs,stamps,{repo:cfg.repo,now,policy});
   const evidence={revision:commit.sha,checkedAt:now,sourceClocks:stamps.map(at=>Number.isFinite(at)?at:null),...(insightClosure?{insightClosure:{status:insightClosure.closure,files:insightClosure.files??null}}:{}),stale:decision.stale??null,subrequestsUsed:budget.used};
   if(!apply){
    // Do not request a dispatch in rehearsal; reflect the configured caps.
    const available=budget.remaining-dispatched;
    const eligible=decision.dispatch&&dispatched<cfg.maximum&&available>0;
    if(eligible)dispatched++;
    results.push({workflow:spec.workflow,outcome:eligible?'would_dispatch':decision.dispatch?(available>0?'dispatch_budget':'subrequest_budget'):decision.reason,reason:decision.reason,requested:false,...evidence});
    continue;
   }
   if(decision.dispatch&&dispatched<cfg.maximum&&budget.remaining){
    await api(path+'/dispatches',{method:'POST',body:JSON.stringify({ref:cfg.ref})});
    dispatched++;results.push({workflow:spec.workflow,outcome:'dispatch_requested',reason:decision.reason,requested:true,...evidence,subrequestsUsed:budget.used});
   }else results.push({workflow:spec.workflow,outcome:decision.dispatch?(budget.remaining?'dispatch_budget':'subrequest_budget'):decision.reason,requested:false,...evidence});
  }catch(error){results.push({workflow:spec.workflow,outcome:'unavailable',reason:error.message});}
 }
 return results;
}
