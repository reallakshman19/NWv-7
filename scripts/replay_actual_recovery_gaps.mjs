// Read-only historical publication intervals and reconstructed decision inputs.
// Genuine immutable Git bytes and actual GitHub workflow history; no dispatch.
// A historical decision is counterfactual, never proof of deployed recovery.
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import policy from '../config/dataset_recovery.json' with {type:'json'};
import {decide} from '../src/services/datasetRecoveryDecision.js';
const pairs=[
 ['breaking_refresh.yml','98b7b5c1dbf3306afe15d65c9e36c65b59dfbdd3','c2c3d1554de4a999d6b0e96a6813d7ad6f6ec8dd'],
 ['weather_refresh.yml','139d9a1d306bb879866848c7238f65eced3136d0','de484623b3a3c5ee0479d35a7bceb3736409e99c'],
 ['sections_snapshot_recovery.yml','8b72a4a74afd84ad4a97b441d1146a9a5543c473','10c393068791c35754a1fc2e9c2f66518e3c79d9'],
];
const repo=process.env.GITHUB_REPOSITORY,token=process.env.GITHUB_RECOVERY_READ_TOKEN;
if(!repo||!token)throw Error('explicit repository and read-only history token required');
const git=(...args)=>execFileSync('git',args,{maxBuffer:32*1024*1024});
const stamp=x=>typeof x==='number'?x:Date.parse(x);
const clock=(revision,path,field)=>{
 const bytes=git('show',revision+':'+path),raw=JSON.parse(bytes);
 const at=stamp(raw[field]);if(!Number.isFinite(at)||at<=0)throw Error('invalid producer clock '+path);
 const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 if(blob!==git('rev-parse',revision+':'+path).toString().trim())throw Error('blob mismatch '+path);
 return {at,blob,bytes:bytes.length};
};
const commitAt=rev=>Date.parse(git('show','-s','--format=%cI',rev).toString().trim());
async function history(workflow,from,to){
 const query=new URLSearchParams({branch:'main',created:new Date(from).toISOString()+'..'+new Date(to).toISOString(),per_page:'100'});
 const response=await fetch('https://api.github.com/repos/'+repo+'/actions/workflows/'+encodeURIComponent(workflow)+'/runs?'+query,{redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'read-only-recovery-replay'}});
 if(!response.ok)throw Error('history HTTP '+response.status);
 const value=await response.json();
 if(!Array.isArray(value.workflow_runs)||value.total_count>value.workflow_runs.length)throw Error('incomplete history');
 return value.workflow_runs;
}
const rows=[];
for(const [workflow,old,next] of pairs){
 const spec=policy.producers.find(x=>x.workflow===workflow);
 const [path,field]=spec.snapshots[0],before=clock(old,path,field),after=clock(next,path,field);
 const beforeCommit=commitAt(old),afterCommit=commitAt(next);
 if(!(after.at>before.at&&afterCommit>beforeCommit&&after.blob!==before.blob))throw Error('nonadvancing publication '+workflow);
 const gapMinutes=(after.at-before.at)/60000,overdueMinutes=Math.max(0,gapMinutes-spec.staleMinutes);
 const firstDue=before.at+spec.staleMinutes*60000;
 const row={workflow,path,old,next,before,after,beforeCommit,afterCommit,gapMinutes,staleMinutes:spec.staleMinutes,overdueMinutes,decisions:[]};
 try{
  // Query a bounded genuine historical window. No inferred successful trigger.
  const runs=await history(workflow,before.at-24*3600000,afterCommit);
  row.runs=runs.map(r=>({id:r.id,event:r.event,status:r.status,conclusion:r.conclusion,createdAt:r.created_at,updatedAt:r.updated_at,attempt:r.run_attempt}));
  for(const now of [...new Set([firstDue,afterCommit-60000])].filter(at=>at>=beforeCommit&&at<afterCommit)){
   const known=runs.filter(r=>stamp(r.created_at)<=now);
   // Current run records cannot reconstruct earlier attempts or terminal
   // timestamps after rerun. Leave uncertain history explicitly unverified.
   if(known.some(r=>r.run_attempt>1)){row.decisions.push({at:now,outcome:'historical_attempt_ambiguous'});continue;}
   const asOf=known.map(r=>stamp(r.updated_at)>now?{...r,status:'in_progress',conclusion:null}:r);
   row.decisions.push({at:now,...decide(spec,asOf,[before.at],{repo,now,policy}),scope:'conservative reconstructed historical decision; not actual dispatch'});
  }
 }catch(error){row.historyError=error.message;}
 rows.push(row);
}
const result={scope:'actual historical Git producer intervals; read-only reconstructed decision inputs; no dispatch, no deployed CPU',rows};
await mkdir('artifacts/freshness-relay',{recursive:true});await writeFile('artifacts/freshness-relay/historical-recovery-gaps.json',JSON.stringify(result,null,2));
console.log('HISTORICAL_RECOVERY_GAPS '+JSON.stringify(result));
