// One GitHub issue per update job that keeps failing on Main. It is opened after
// three failures in a row and closed after the next success.
import {pathToFileURL} from 'node:url';
import {readPolicy} from './dataset_recovery.mjs';

export const FAILURES_BEFORE_ALERT=3;
const SITE='pages-web-deploy.yml';
const marker=workflow=>`<!-- publication-alert:${workflow} -->`;
const BOT='github-actions[bot]';

/** Leading failures among finished runs of Main; unfinished and skipped runs say nothing. */
export function failureStreak(runs,repo){
 const done=runs.filter(r=>r.head_branch==='main'&&r.event!=='pull_request'&&r.status==='completed'&&
   r.head_repository?.full_name?.toLowerCase()===repo.toLowerCase()&&
   ['success','failure','timed_out','startup_failure'].includes(r.conclusion))
   .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
 const good=done.findIndex(r=>r.conclusion==='success');
 return {failures:done.slice(0,good<0?done.length:good),lastGood:done[good]||null};
}

const when=value=>new Date(value).toISOString().slice(0,16).replace('T',' ')+' UTC';
export function planAlert({workflow,runs,repo,open}){
 const {failures,lastGood}=failureStreak(runs,repo);
 if(open){
   if(failures.length||!lastGood)return null;
   return {action:'close',number:open.number,body:`Working again since ${when(lastGood.updated_at)}: ${lastGood.html_url}`};
 }
 if(failures.length<FAILURES_BEFORE_ALERT)return null;
 const [latest]=failures,name=latest.name||workflow;
 return {action:'open',title:`Updates keep failing: ${name}`,body:[
   workflow===SITE?'The website is not being updated. It still shows the last version that was published.'
     :'This data is not being updated. The site still shows the last data that was published.','',
   `- Failures in a row: ${failures.length}`,
   `- Last success: ${lastGood?when(lastGood.updated_at):'none in the recent runs'}`,
   `- Latest failed run: ${latest.html_url}`,'',
   'This issue closes by itself after the next success.','',marker(workflow)].join('\n')};
}

export async function alerts({repo,token,apply,policy,request=fetch}){
 if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)||!token)throw Error('GitHub authorization required');
 const api=async(path,method='GET',body)=>{
   const response=await request('https://api.github.com/repos/'+repo+path,{method,body:body&&JSON.stringify(body),
     headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw Error(`${method} ${path.split('?')[0]} HTTP ${response.status}`);
   return response.json();
 };
 // Only issues this job wrote; anyone may copy the marker into their own issue.
 const issues=(await api('/issues?state=open&per_page=100&creator='+encodeURIComponent(BOT))).filter(row=>!row.pull_request&&row.user?.login===BOT);
 const outcomes=[];
 for(const workflow of [SITE,...policy.producers.map(p=>p.workflow)]){
   try{
     const {workflow_runs:runs}=await api(`/actions/workflows/${encodeURIComponent(workflow)}/runs?branch=main&status=completed&per_page=50`);
     const plan=planAlert({workflow,runs,repo,open:issues.find(row=>row.body?.includes(marker(workflow)))});
     if(plan&&apply){
       if(plan.action==='open')await api('/issues','POST',{title:plan.title,body:plan.body,assignees:[repo.split('/')[0]]});
       else{
         await api(`/issues/${plan.number}/comments`,'POST',{body:plan.body});
         await api(`/issues/${plan.number}`,'PATCH',{state:'closed',state_reason:'completed'});
       }
     }
     outcomes.push({workflow,action:plan?.action||'none',applied:Boolean(plan&&apply)});
   }catch(error){outcomes.push({workflow,action:'failed',error:String(error.message)});}
 }
 return outcomes;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const rows=await alerts({repo:process.env.GITHUB_REPOSITORY,token:process.env.GH_TOKEN,apply:process.argv.includes('--apply'),policy:await readPolicy()});
 console.log(JSON.stringify(rows,null,2));
 for(const row of rows)if(row.action==='failed')console.log('::warning::'+row.workflow+' '+row.error);
}
