const MIN=60000;
const stamp=v=>typeof v==='number'&&Number.isFinite(v)&&v>0?v:typeof v==='string'?Date.parse(v):NaN;
const directEvents=new Set(['schedule','workflow_dispatch']);
const directAttempt=(r,spec)=>directEvents.has(r.event)||(spec.workflow==='insight_refresh.yml'&&r.event==='push');
function trusted(r,repo,spec){
 return r?.head_branch==='main'&&r.head_repository?.full_name?.toLowerCase()===repo.toLowerCase()&&
 (directAttempt(r,spec)||(['sections_snapshot_recovery.yml','insight_refresh.yml'].includes(spec.workflow)&&r.event==='workflow_run'));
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
 // Each further failure in a row doubles the wait, up to one normal interval.
 const streak=recent.findIndex(x=>x.r.conclusion==='success');
 const cooldown=Math.min(policy.failureCooldownMinutes*2**((streak<0?recent.length:streak)-1),spec.intervalMinutes);
 // A successful workflow is not proof of fresh content. Do not hammer an
 // unavailable upstream; after success, wait one normal acquisition interval.
 if(failed&&age>=cooldown*MIN)
   return {dispatch:true,reason:'failed_attempt_reacquire',stale};
 if(failed)return {dispatch:false,reason:'failure_cooldown',stale};
 if(stale&&age>=spec.intervalMinutes*MIN)return {dispatch:true,reason:valid?'snapshot_overdue':'snapshot_missing_or_invalid',stale};
 if(stale)return {dispatch:false,reason:'stale_after_recent_attempt',stale};
 return {dispatch:false,reason:'snapshot_recent',stale:false};
}
