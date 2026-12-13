import policy from '../../../config/dataset_recovery.json';
import {decide} from '../../../src/services/datasetRecoveryDecision.js';
// Recovery policy comes from the same reviewed registry as GitHub Actions.
// Do not use Git commit timestamps as acquisition clocks.
export function recoveryDecision({committedAt,run,minutes,cooldown,now}){
  if(Number.isFinite(committedAt)&&committedAt>now)return 'future_commit_clock';
  if(Number.isFinite(committedAt)&&now-committedAt<minutes*60000)return 'current';
  if(run&&run.status!=='completed')return 'in_flight';
  const attempted=Date.parse(run?.created_at||'');
  if(Number.isFinite(attempted)&&now-attempted<cooldown*60000)return 'cooldown';
  return 'dispatch';
}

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
export async function supervise(env,now=Date.now()){
 const cfg=readRecoveryConfig(env);
 if(!env.GITHUB_RECOVERY_TOKEN)throw Error('recovery_token_missing');
 const root='https://api.github.com/repos/'+cfg.repo;
 const api=async(path,options={})=>{
  const response=await fetch(root+path,{...options,redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+env.GITHUB_RECOVERY_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'freshness-supervisor','Content-Type':'application/json'}});
  if(!response.ok)throw Error('github_http_'+response.status);
  return response.status===204?null:response.json();
 };
 const results=[];let dispatched=0;
 let commit;
 try{commit=await api('/commits/'+cfg.ref);}catch(error){return cfg.specs.map(spec=>({workflow:spec.workflow,outcome:'unavailable',reason:error.message}));}
 for(const spec of cfg.specs){
  try{
   const path='/actions/workflows/'+encodeURIComponent(spec.workflow);
   const history=await api(path+'/runs?branch=main&per_page='+policy.lookbackRuns);
   const stamps=await Promise.all(spec.snapshots.map(async([file,field])=>{
    try{
     const response=await fetch('https://raw.githubusercontent.com/'+cfg.repo+'/'+commit.sha+'/'+file,{redirect:'error',signal:AbortSignal.timeout(10000)});
     if(!response.ok)return NaN;
     return sourceClock(await response.json(),field);
    }catch{return NaN;}
   }));
   const decision=decide(spec,history.workflow_runs,stamps,{repo:cfg.repo,now,policy});
   if(decision.dispatch&&dispatched<cfg.maximum){
    await api(path+'/dispatches',{method:'POST',body:JSON.stringify({ref:cfg.ref})});
    dispatched++;results.push({workflow:spec.workflow,outcome:'dispatch_requested',reason:decision.reason});
   }else results.push({workflow:spec.workflow,outcome:decision.dispatch?'dispatch_budget':decision.reason});
  }catch(error){results.push({workflow:spec.workflow,outcome:'unavailable',reason:error.message});}
 }
 return results;
}
