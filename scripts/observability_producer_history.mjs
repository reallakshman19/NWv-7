// Independent GitHub-only producer-run history. No application imports,
 // provider fetches, logs, payloads, account names or browser observations.
import {readdir,readFile,writeFile,mkdir,unlink,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
export const PRODUCERS=Object.freeze({
 'breaking_refresh.yml':'breaking','civic_refresh.yml':'civic',
 'weather_refresh.yml':'weather','insight_refresh.yml':'insight',
 'buzz_rolling_retention.yml':'buzz','upahead_refresh.yml':'upAhead',
 'retail_offers_refresh.yml':'offers','market_economy_news.yml':'market',
 'travel-local-news.yml':'sections','sections_snapshot_recovery.yml':'sections','daily_brief.yml':'newspaper'
});
const DAY=86400000,CONCLUSIONS=new Set(['success','failure','cancelled','timed_out','action_required','neutral','skipped','stale','startup_failure']);
const failures=new Set(['failure','timed_out','action_required','startup_failure']);
const iso=x=>{const n=Date.parse(x);return Number.isFinite(n)?new Date(n).toISOString():null;};
export function normalizeProducerRun(raw,workflow,repo){
 if(!Object.hasOwn(PRODUCERS,workflow)||raw?.status!=='completed'||raw.head_branch!=='main'||raw.head_repository?.full_name?.toLowerCase()!==repo.toLowerCase()||raw.event==='pull_request'||raw.event==='pull_request_target')return null;
 if(!Number.isSafeInteger(raw.id)||raw.id<1||!Number.isSafeInteger(raw.run_attempt)||raw.run_attempt<1)return null;
 const observedAt=iso(raw.updated_at),startedAt=iso(raw.run_started_at),createdAt=iso(raw.created_at);
 if(!observedAt||!createdAt)return null;
 return {id:raw.id+':'+raw.run_attempt,runId:raw.id,attempt:raw.run_attempt,workflow,moduleId:PRODUCERS[workflow],observedAt,createdAt,startedAt,
   conclusion:CONCLUSIONS.has(raw.conclusion)?raw.conclusion:'unknown',
   elapsedMs:startedAt&&Date.parse(observedAt)>=Date.parse(startedAt)?Date.parse(observedAt)-Date.parse(startedAt):null,
   commit:/^[a-f0-9]{40}$/i.test(raw.head_sha||'')?raw.head_sha:null};
}
export function mergeRuns(previous,incoming,{now=Date.now(),days=90}={}){
 const cutoff=new Date(now-(days-1)*DAY).toISOString().slice(0,10),byId=new Map();
 for(const row of [...previous,...incoming]){
   if(!row||!Object.hasOwn(PRODUCERS,row.workflow)||typeof row.id!=='string'||!/^\d+:\d+$/.test(row.id)||!iso(row.observedAt)||row.observedAt.slice(0,10)<cutoff)continue;
   const key=row.workflow+':'+row.id,old=byId.get(key);
    if(!old||row.observedAt>=old.observedAt)byId.set(key,row);
 }
 return [...byId.values()].sort((a,b)=>a.observedAt.localeCompare(b.observedAt)||a.workflow.localeCompare(b.workflow)||a.id.localeCompare(b.id));
}
export function summarizeRuns(rows){
 const groups=new Map();
 for(const r of rows){
   const g=groups.get(r.workflow)||{workflow:r.workflow,moduleId:r.moduleId,observed:0,success:0,failed:0,other:0,elapsedMs:0,timed:0,lastRun:null};
   g.observed++;if(r.conclusion==='success')g.success++;else if(failures.has(r.conclusion))g.failed++;else g.other++;
   if(Number.isFinite(r.elapsedMs)){g.elapsedMs+=r.elapsedMs;g.timed++;}g.lastRun=r;groups.set(r.workflow,g);
 }
 return [...groups.values()].map(g=>({...g,observedSuccessRate:g.success+g.failed?g.success/(g.success+g.failed):null,meanElapsedMs:g.timed?g.elapsedMs/g.timed:null}));
}
export function reconstructRunIncidents(rows){
 const active=new Map(),incidents=[];
 for(const r of rows){
   const prior=active.get(r.workflow);
   if(failures.has(r.conclusion)){
     if(prior){prior.lastFailureAt=r.observedAt;prior.failures++;prior.lastRunId=r.runId;}
     else {const next={id:r.workflow+':'+r.id,workflow:r.workflow,moduleId:r.moduleId,firstObservedAt:r.observedAt,lastFailureAt:r.observedAt,firstRunId:r.runId,lastRunId:r.runId,failures:1,state:'active',recoveredAt:null};active.set(r.workflow,next);incidents.push(next);}
   }else if(r.conclusion==='success'&&prior){prior.state='recovered';prior.recoveredAt=r.observedAt;prior.recoveryRunId=r.runId;active.delete(r.workflow);}
 }
 return incidents;
}
export function buildProducerHistory(rows,coverage,now=Date.now(),publications=[]){
 const groups=new Map();for(const r of rows){const day=r.observedAt.slice(0,10),list=groups.get(day)||[];list.push(r);groups.set(day,list);}
 const days=[...groups].sort(([a],[b])=>b.localeCompare(a)).map(([day,runs])=>({version:1,kind:'producer-day',day,runs,summary:summarizeRuns(runs)}));
 return {days,manifest:{version:1,kind:'producer-manifest',generatedAt:new Date(now).toISOString(),basis:'observed completed GitHub workflow attempts; not provider availability, content validity, or uptime',coverage,
   days:days.map(d=>({day:d.day,path:'days/'+d.day+'.json',observed:d.runs.length})),publications,summary:summarizeRuns(rows),incidents:reconstructRunIncidents(rows).slice(-250)}};
}
// GitHub filtered lists return at most 1,000 runs and only the latest
// attempt for each run. Retrieve missing earlier attempts within a shared
// bounded request budget, without calling any production provider.
export async function collectProducerRuns({repo,token,fetcher=fetch,now=Date.now(),maxPages=8,windowDays=2,priorRows=[],maxAttemptRequests=60}){
 if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)||!token)throw Error('Missing GitHub authorization');
 const days=Math.max(2,Math.min(7,Number(windowDays)||2)),since=new Date(now-days*DAY).toISOString();
 const rows=[],coverage=[],known=new Set(priorRows.map(r=>r.workflow+':'+r.id));
 const pages=Math.max(1,Math.min(10,Number(maxPages)||8));
 let budget=Math.max(0,Math.min(100,Number(maxAttemptRequests)||0)),rateLimited=false;
 const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
 async function get(path){
   const response=await fetcher('https://api.github.com/repos/'+repo+path,{headers,signal:AbortSignal.timeout(20000)});
   if(!response.ok){
     if(response.status===429||response.headers?.get('x-ratelimit-remaining')==='0'||response.headers?.get('retry-after'))rateLimited=true;
     throw Error('HTTP_'+response.status);
   }
   return response.json();
 }
 const add=(row)=>{if(!row)return;rows.push(row);known.add(row.workflow+':'+row.id);};
 for(const workflow of Object.keys(PRODUCERS)){
   let fetched=0,complete=false,error=null,attemptFetched=0,attemptMissing=0,attemptKnown=0,attemptErrors=0,rejected=0;
   const returned=new Set(),latest=[];
   for(let page=1;page<=pages;page++){
     if(rateLimited){error='RATE_LIMIT_DEFERRED';break;}
     try{
       const data=await get('/actions/workflows/'+workflow+'/runs?branch=main&status=completed&created='+encodeURIComponent('>='+since)+'&per_page=100&page='+page);
       if(!Array.isArray(data.workflow_runs)){error='INVALID_RESPONSE';break;}
       fetched+=data.workflow_runs.length;
       for(const raw of data.workflow_runs){
         const row=normalizeProducerRun(raw,workflow,repo);
         if(!row){rejected++;continue;}
         if(returned.has(row.runId)){continue;}
         returned.add(row.runId);latest.push(row);add(row);
       }
       const total=Number.isSafeInteger(data.total_count)?data.total_count:null;
       if(data.workflow_runs.length<100){complete=total===null||total<=fetched;if(!complete)error='PARTIAL_LIST';break;}
       if(total!==null&&total<=fetched&&fetched<1000){complete=true;break;}
     }catch(e){error=/^HTTP_\d+$/.test(e?.message)?e.message:'REQUEST_FAILED';break;}
   }
   // Do not declare all attempts observed merely because listing succeeded.
   for(const row of latest){
     attemptMissing+=Math.max(0,row.attempt-101);
      for(let n=1;n<Math.min(row.attempt,101);n++){
       const id=workflow+':'+row.runId+':'+n;
       if(known.has(id)){attemptKnown++;continue;}
       if(!budget||rateLimited){attemptMissing++;continue;}
       budget--;
       try{
         const raw=await get('/actions/runs/'+row.runId+'/attempts/'+n);
         const previous=normalizeProducerRun(raw,workflow,repo);
         if(!previous||previous.runId!==row.runId||previous.attempt!==n)throw Error('ATTEMPT_IDENTITY');
         add(previous);attemptFetched++;
       }catch{attemptMissing++;attemptErrors++;}
     }
   }
   coverage.push({workflow,moduleId:PRODUCERS[workflow],windowStart:since,fetched,uniqueRuns:returned.size,rejected,complete:complete&&rejected===0,error,attemptFetched,attemptKnown,attemptMissing,attemptErrors,
     attemptCoverage:attemptMissing?'partial earlier attempts':!complete||rejected?'incomplete run listing; earlier attempts not established':'earlier attempts of returned runs reconciled; older reruns outside created window not established'});
 }
 return {rows,coverage};
}
async function readStoredRuns(output){
 const folder=join(output,'days');let files;
 try{files=await readdir(folder);}catch(e){if(e.code==='ENOENT')return [];throw e;}
 const existing=[];
 for(const file of files.filter(x=>/^\d{4}-\d{2}-\d{2}\.json$/.test(x))){
   const data=JSON.parse(await readFile(join(folder,file),'utf8'));
   if(data.version!==1||data.kind!=='producer-day'||!Array.isArray(data.runs))throw Error('Invalid existing producer partition '+file);
   existing.push(...data.runs);
 }
 return existing;
}
export async function writeProducerHistory(output,{rows,coverage,publications=[]},now=Date.now()){
 const folder=join(output,'days');await mkdir(folder,{recursive:true});const existing=await readStoredRuns(output),files=await readdir(folder);
 const merged=mergeRuns(existing,rows,{now}),result=buildProducerHistory(merged,coverage,now,publications),keep=new Set(result.days.map(d=>d.day+'.json'));
 for(const day of result.days)await writeFile(join(folder,day.day+'.json'),JSON.stringify(day)+'\n');
 for(const file of files)if(/^\d{4}-\d{2}-\d{2}\.json$/.test(file)&&!keep.has(file))await unlink(join(folder,file));
 await writeFile(join(output,'manifest.json'),JSON.stringify(result.manifest)+'\n');
 return {observed:merged.length,days:result.days.length,coverage};
}
// Read only published evidence already present in the checkout. No content
// bodies, source URLs, errors, queries, location preferences or article text.
const count=x=>Array.isArray(x)?x.length:null;
const numeric=x=>Number.isFinite(x)&&x>=0?x:null;
const stamp=x=>typeof x==='number'&&x>0&&x<8640000000000000?new Date(x).toISOString():typeof x==='string'?iso(x):null;
const status=x=>typeof x==='string'&&['ok','partial','failed','success','complete','empty','healthy','unavailable','PASS','WARN','FAIL','degraded'].includes(x)?x:null;
export function summarizePublication(kind,data){
 if(!data||typeof data!=='object')return null;
 if(kind==='breaking')return {moduleId:'breaking',publishedAt:stamp(data.fetchedAt),attemptedAt:stamp(data.scan?.attemptedAt),lastSuccessfulAt:stamp(data.scan?.lastSuccessfulAt),lastCompleteAt:stamp(data.scan?.lastCompleteAt),status:status(data.scan?.status),successfulCount:numeric(data.scan?.successfulFeeds),expectedCount:numeric(data.scan?.expectedFeeds),recoveredCount:numeric(data.scan?.recoveredReports),outputCount:count(data.breaking)};
 if(kind==='weather'){const h=data.sourceHealth?.weather;return {moduleId:'weather',publishedAt:stamp(data.fetchedAt),generatedAt:stamp(data.generatedAt),status:status(h?.status),successfulCount:count(h?.loadedCities),failedCount:count(h?.failedCities)};}
 if(kind==='civic'){const h=data.runReceipt||{};return {moduleId:'civic',scope:typeof data.cityId==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(data.cityId)?data.cityId:null,publishedAt:stamp(data.fetchedAt),attemptedAt:stamp(h.observedAt),offline:h.offline===true,expectedCount:numeric(h.expectedCount),checkedCount:numeric(h.checkedCount),successfulCount:numeric(h.successfulCount),failedCount:numeric(h.failedCount),skippedCount:numeric(h.skippedCount),inputCount:numeric(h.inputCount),outputCount:numeric(h.outputCount),visibleCount:numeric(h.visibleCount),acquisitionMs:numeric(h.acquisitionMs),processingMs:numeric(h.processingMs)};}
 if(kind==='buzz')return {moduleId:'buzz',generatedAt:stamp(data.generatedAt),sourceObservedAt:stamp(data.source?.fetchedAt),status:status(data.status),retainedAcrossSourceGap:numeric(data.retainedAcrossSourceGap),sourceReverifiedRows:numeric(data.sourceReverifiedRows)};
 if(kind==='market')return {moduleId:'market',scope:'economy-news',publishedAt:stamp(data.checkedAt),outputCount:count(data.items)};
 if(kind==='insight')return {moduleId:'insight',publishedAt:stamp(data.fetchedAt),generatedAt:stamp(data.generatedAt),attemptedAt:stamp(data.acquisitionSummary?.checkedAt),successfulCount:numeric(data.acquisitionSummary?.successfulSources),failedCount:numeric(data.acquisitionSummary?.failedSources),outputCount:count(data.stories)??count(data.items)??count(data.articles)};
 if(kind==='sections'){const rows=Object.values(data.sections||{}).filter(Array.isArray);return {moduleId:'sections',publishedAt:stamp(data.fetchedAt),generatedAt:stamp(data.generatedAt),outputCount:rows.length?rows.reduce((n,x)=>n+x.length,0):count(data.frontPage),contentHash:typeof data.contentHash==='string'&&/^[0-9a-f]{8,64}$/i.test(data.contentHash)?data.contentHash:null,countBasis:'section entries (not unique stories)'};}
 if(kind==='upAhead')return {moduleId:'upAhead',publishedAt:stamp(data.fetchedAt),generatedAt:stamp(data.generatedAt),successfulCount:numeric(data.acquisitionSummary?.successfulSources),failedCount:numeric(data.acquisitionSummary?.failedSources),expectedCount:numeric(data.acquisitionSummary?.attemptedSources),outputCount:count(data.items)};
 if(kind==='offers')return {moduleId:'offers',publishedAt:stamp(data.fetchedAt),successfulCount:count(data.successfulRetailers),outputCount:count(data.items)};
 if(kind==='newspaper'){const sources=data.sourceStatus||{},values=['THE_HINDU','INDIAN_EXPRESS','DINAMANI','DAILY_THANTHI'].filter(x=>Object.hasOwn(sources,x)).map(x=>numeric(sources[x]?.currentCount));return {moduleId:'newspaper',publishedAt:stamp(data.lastUpdated),outputCount:values.length&&values.every(x=>x!==null)?values.reduce((a,b)=>a+b,0):null,publishers:['THE_HINDU','INDIAN_EXPRESS','DINAMANI','DAILY_THANTHI'].filter(x=>Object.hasOwn(sources,x)).map(scope=>({scope,currentCount:numeric(sources[scope]?.currentCount),previewCount:numeric(sources[scope]?.previewCount)}))};}
 return null;
}
export async function readPublishedEvidence(root=process.cwd()){
 const specs=[['breaking','public/newsdata/breaking_latest.json'],['weather','public/data/weather_snapshot.json'],['buzz','public/newsdata/buzz_retention_report.json'],['market','public/data/market_economy_news.json'],['insight','public/newsdata/insight_latest.json'],['sections','public/newsdata/sections_latest.json'],['upAhead','public/data/up_ahead.json'],['offers','public/data/retail_offers.json'],['newspaper','public/data/epaper_data.json']];
 try{for(const file of (await readdir(join(root,'public/data/civic'))).filter(x=>x!=='manifest.json'&&/^[A-Za-z0-9_-]+\.json$/.test(x)).slice(0,32))specs.push(['civic','public/data/civic/'+file]);}catch{/* source may not exist */}
 const result=[];
 for(const [kind,path] of specs){try{const name=join(root,path);if((await stat(name)).size>30*1024*1024)throw Error('size');const row=summarizePublication(kind,JSON.parse(await readFile(name,'utf8')));if(row&&(kind!=='civic'||row.scope))result.push({...row,evidence:'published-snapshot-metadata'});}catch{result.push({moduleId:kind,evidence:'unavailable'});}}
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const output=process.argv[2];if(!output)throw Error('Output directory required');
 const priorRows=await readStoredRuns(output);let windowDays=priorRows.length?2:7;
 try{const manifest=JSON.parse(await readFile(join(output,'manifest.json'),'utf8'));const elapsed=(Date.now()-Date.parse(manifest.generatedAt))/DAY;if(Number.isFinite(elapsed))windowDays=Math.max(windowDays,Math.min(7,Math.ceil(elapsed)+1));}catch{/* first collection: seven-day bounded backfill */}
 const result=await collectProducerRuns({repo:process.env.GITHUB_REPOSITORY,token:process.env.GH_TOKEN,priorRows,windowDays});
 result.publications=await readPublishedEvidence();
 console.log(JSON.stringify(await writeProducerHistory(output,result)));
}
