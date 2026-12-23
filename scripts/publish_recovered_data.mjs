// Waits for the collectors that dataset_recovery.mjs started, then starts one
// site deploy if any of them delivered.
import {pathToFileURL} from 'node:url';

export async function publishRecovered({repo,token,workflows,since,waitMs=8*60000,pollMs=15000,request=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms)),clock=Date.now}){
 if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)||!token)throw Error('GitHub authorization required');
 if(!Number.isFinite(Date.parse(since)))throw Error('Start time required');
 const api=(path,method='GET',body)=>request('https://api.github.com/repos/'+repo+path,{method,body:body&&JSON.stringify(body),
   headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(20000)});
 const deadline=clock()+waitMs,waiting=new Set(workflows),delivered=[];
 for(;;){
   for(const workflow of [...waiting]){
     try{
       const response=await api(`/actions/workflows/${encodeURIComponent(workflow)}/runs?branch=main&event=workflow_dispatch&per_page=10`);
       if(!response.ok)continue;
       const run=(await response.json()).workflow_runs.find(r=>Date.parse(r.created_at)>=Date.parse(since));
       if(run?.status!=='completed')continue;
       waiting.delete(workflow);if(run.conclusion==='success')delivered.push(workflow);
     }catch{/* ask again at the next turn */}
   }
   if(!waiting.size||clock()+pollMs>deadline)break;
   await sleep(pollMs);
 }
 // A collector that is still running after the wait is published by a later deploy.
 if(delivered.length){
   const sent=await api('/actions/workflows/pages-web-deploy.yml/dispatches','POST',{ref:'main'});
   if(!sent.ok)throw Error('deploy HTTP '+sent.status);
 }
 return {delivered,unfinished:[...waiting],deployed:delivered.length>0};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await publishRecovered({repo:process.env.GITHUB_REPOSITORY,token:process.env.GH_TOKEN,
   workflows:(process.env.RECOVERY_STARTED||'').split(',').filter(Boolean),since:process.env.RECOVERY_SINCE});
 console.log(JSON.stringify(result));
 if(result.unfinished.length)console.log('::warning::Still running: '+result.unfinished.join(', '));
}
