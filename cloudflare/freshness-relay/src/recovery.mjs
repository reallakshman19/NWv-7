// GitHub is the only persistent store. No D1, KV, queue, or browser token.
const workflowName = /^[a-zA-Z0-9_-]+\.ya?ml$/;
const repoName = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
export function readRecoveryConfig(env) {
  const repo=env.GITHUB_REPOSITORY, ref=env.GITHUB_REF;
  if(!repoName.test(repo||'') || !/^[a-zA-Z0-9._/-]+$/.test(ref||'')) throw Error('invalid_repository_configuration');
  const policies=JSON.parse(env.RECOVERY_POLICIES_JSON||'null');
  const maximum=Number(env.RECOVERY_MAX_DISPATCHES), cooldown=Number(env.RECOVERY_COOLDOWN_MINUTES);
  if(!Array.isArray(policies)||!policies.length||policies.length>15||!Number.isInteger(maximum)||maximum<1||maximum>policies.length||!Number.isFinite(cooldown)||cooldown<1) throw Error('invalid_recovery_configuration');
  const names=new Set();
  for(const p of policies){
    if(!workflowName.test(p.workflow||'')||names.has(p.workflow)||!/^public\/(?:newsdata|data)\/[a-zA-Z0-9_./-]+\.json$/.test(p.path||'')||p.path.includes('..')||!Number.isFinite(p.minutes)||p.minutes<1) throw Error('invalid_dataset_policy');
    names.add(p.workflow);
  }
  return {repo,ref,policies,maximum,cooldown};
}
export function recoveryDecision({committedAt,run,minutes,cooldown,now}){
  if(Number.isFinite(committedAt)&&committedAt>now)return 'future_commit_clock';
  if(Number.isFinite(committedAt)&&now-committedAt<minutes*60000)return 'current';
  if(run&&run.status!=='completed')return 'in_flight';
  const attempted=Date.parse(run?.created_at||'');
  if(Number.isFinite(attempted)&&now-attempted<cooldown*60000)return 'cooldown';
  return 'dispatch';
}
export async function supervise(env,now=Date.now()){
  const cfg=readRecoveryConfig(env);
  if(!env.GITHUB_RECOVERY_TOKEN)throw Error('recovery_token_missing');
  const root='https://api.github.com/repos/'+cfg.repo;
  const api=async(path,options={})=>{
    const response=await fetch(root+path,{...options,redirect:'error',signal:AbortSignal.timeout(10000),headers:{
      Authorization:'Bearer '+env.GITHUB_RECOVERY_TOKEN,Accept:'application/vnd.github+json',
      'X-GitHub-Api-Version':'2022-11-28','User-Agent':'freshness-supervisor','Content-Type':'application/json'
    }});
    if(!response.ok)throw Error('github_http_'+response.status);
    return response.status===204?null:response.json();
  };
  const results=[];let dispatched=0;
  for(const p of cfg.policies){
    try{
      const q=new URLSearchParams({sha:cfg.ref,path:p.path,per_page:'1'});
      const commits=await api('/commits?'+q);
      const committedAt=Date.parse(commits?.[0]?.commit?.committer?.date||'');
      const runs=await api('/actions/workflows/'+p.workflow+'/runs?'+new URLSearchParams({branch:cfg.ref,per_page:'1'}));
      const decision=recoveryDecision({committedAt,run:runs.workflow_runs?.[0],minutes:p.minutes,cooldown:cfg.cooldown,now});
      if(decision==='dispatch'&&dispatched<cfg.maximum){
        await api('/actions/workflows/'+p.workflow+'/dispatches',{method:'POST',body:JSON.stringify({ref:cfg.ref})});
        dispatched++;results.push({workflow:p.workflow,outcome:'dispatch_requested'});
      }else results.push({workflow:p.workflow,outcome:decision==='dispatch'?'dispatch_budget':decision});
    }catch(error){results.push({workflow:p.workflow,outcome:'unavailable',reason:error.message});}
  }
  return results;
}
