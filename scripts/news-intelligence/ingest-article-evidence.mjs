// Private shadow intake. No ranking or publication state is written here.
import {createHash} from 'node:crypto';
import {readFile,stat,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {ARTICLE_WITNESS_SCHEMA,versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {partitionProspectiveCaptureReports} from './prospective-ranked-capture.mjs';
import {readBoundArticleClock} from './prospective-source-clocks.mjs';
import {promoteScopedWeekdayWitness} from './prospective-ranked-capture.mjs';
import {reportPublisherTarget,validPublisherRoute} from './publisher-route.mjs';

export const INTAKE_SCHEMA='article-intake-v1';
const hour=3600000,maxRecords=40,maxPriorLeads=10,maxPerFamily=8,hash=/^[a-f0-9]{64}$/u;
const instant=n=>Number.isSafeInteger(n)&&n>0;
export const evidenceDigest=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function readPriorIntakeLeads({path,sha256,newCutoff}){
 if(!hash.test(sha256??'')||!instant(newCutoff))throw Error('Require a pinned prior reader manifest and current ledger cutoff');
 const file=await realpath(path),st=await stat(file);
 if(!st.isFile()||st.size>512000)throw Error('Prior reader manifest must be a bounded file');
 const bytes=await readFile(file);
 if(bytes.length>512000||evidenceDigest(bytes)!==sha256)throw Error('Prior reader digest mismatch');
 const manifest=JSON.parse(bytes),priorCutoff=manifest.referenceMs;
 if(manifest.version!==1||!instant(priorCutoff)||priorCutoff>=newCutoff||
   !Array.isArray(manifest.stories)||manifest.stories.length<1||manifest.stories.length>maxPriorLeads||
   manifest.stories.some(r=>typeof r?.id!=='string'||typeof r.anchorUrl!=='string'||!r.anchorUrl))
  throw Error('Expected a strictly older, bounded ranked reader manifest');
 return {priorCutoff,sha256,leadUrls:[...new Set(manifest.stories.map(r=>r.anchorUrl))]};
}

export function intakeSelection({reports,start,allowedHosts,priorLeads=null,priorityUrls=[],retainedPolicy=null,skipUrls=[]}){
 if(!instant(start)||!Array.isArray(allowedHosts)||!allowedHosts.length||allowedHosts.length>40||
   allowedHosts.some(h=>typeof h!=='string'||!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/u.test(h)))throw Error('Expected a bounded HTTPS publisher roster and intake clock');
 if(priorLeads&&(!instant(priorLeads.priorCutoff)||priorLeads.priorCutoff>=start||
   !Array.isArray(priorLeads.leadUrls)||priorLeads.leadUrls.length>maxPriorLeads||
   priorLeads.leadUrls.some(u=>typeof u!=='string'||!u)))throw Error('Invalid prior lead basis');
 if(retainedPolicy&&(!Number.isFinite(retainedPolicy.hours)||retainedPolicy.hours<=2||
   !Number.isInteger(retainedPolicy.limit)||retainedPolicy.limit<1||retainedPolicy.limit>=maxRecords))
  throw Error('Explicit bounded retained-ranked capture policy required');
 const prioritySet=new Set(priorityUrls),skip=new Set(skipUrls);
 const hosts=new Set(allowedHosts),seen=new Set(),byHost=new Map(),available=new Map();
 for(const r of reports){
  if(seen.has(r.url))throw Error('Expected unique source versions at intake');
  seen.add(r.url);
  if(!instant(r.firstObservedAt)||r.firstObservedAt>start||skip.has(r.url))continue;
  const recent=r.firstObservedAt>=start-2*hour;
  const retained=Boolean(!recent&&retainedPolicy&&prioritySet.has(r.url)&&instant(r.publishedAt)&&
   r.publishedAt<=r.firstObservedAt&&r.publishedAt>=start-retainedPolicy.hours*hour);
  if(!recent&&!retained)continue;
  let u;try{u=new URL(r.url)}catch{continue}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts.has(u.hostname))continue;
  const family=u.hostname.replace(/^www\./u,'');
  if(!byHost.has(family))byHost.set(family,[]);
  if(recent)byHost.get(family).push(r);available.set(r.url,{report:r,family,retained});
 }
 const order=(a,b)=>b.firstObservedAt-a.firstObservedAt||(a.url<b.url?-1:a.url>b.url?1:0);
 const used=new Set(),familyCounts=new Map(),reserved=[];
 // Only exact prior visible leads, and only a source version first seen
 // after that edition. Same headline/domain or an alternate is not enough.
 for(const url of priorLeads?.leadUrls??[]){
  const row=available.get(url);
  if(!row||row.retained||row.report.firstObservedAt<=priorLeads.priorCutoff||used.has(url)||
     (familyCounts.get(row.family)??0)>=maxPerFamily||reserved.length>=maxPriorLeads)continue;
  used.add(url);familyCounts.set(row.family,(familyCounts.get(row.family)??0)+1);reserved.push(row.report);
 }
 // Current ranked lead URLs are exact acquisition priorities, not identity
 // votes. They share the same global and per-origin capture limits.
 const priorReservedUrls=reserved.map(r=>r.url);
 const retainedUrls=[];
 // Reserve a bounded slice for previously ranked exact versions before the
 // recent queue. These are new observations, not archived edition evidence.
 if(retainedPolicy)for(const url of priorityUrls){
  const row=available.get(url);
  if(!row?.retained||used.has(url)||retainedUrls.length>=retainedPolicy.limit||
    (familyCounts.get(row.family)??0)>=maxPerFamily)continue;
  used.add(url);familyCounts.set(row.family,(familyCounts.get(row.family)??0)+1);reserved.push(row.report);retainedUrls.push(url);
 }
 for(const url of priorityUrls){
  const row=available.get(url);
  if(!row||row.retained||used.has(url)||(familyCounts.get(row.family)??0)>=maxPerFamily||reserved.length>=maxRecords)continue;
  used.add(url);familyCounts.set(row.family,(familyCounts.get(row.family)??0)+1);reserved.push(row.report);
 }
 const queues=[...byHost].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([family,rows])=>
  rows.filter(r=>!used.has(r.url)).sort(order).slice(0,maxPerFamily-(familyCounts.get(family)??0)));
 const out=[...reserved];
 for(let i=0;i<maxPerFamily;i++)for(const queue of queues)if(queue[i]&&out.length<maxRecords)out.push(queue[i]);
 return {targets:out,reservedUrls:priorReservedUrls,retainedUrls};
}
export function intakeCandidates(args){
 return intakeSelection(args).targets;
}

export async function captureIntakeArticleEvidence({reports,allowedHosts,policy,now=Date.now,capture,priorLeads=null,priorityUrls=[],retainedPolicy=null,skipUrls=[]}){
 const startedAt=now(),{targets,reservedUrls,retainedUrls}=intakeSelection({reports,start:startedAt,allowedHosts,priorLeads,priorityUrls,retainedPolicy,skipUrls});
 const get=capture??(await import('./article-witness-capture.mjs')).captureArticleWitnesses;
 const results=await Promise.all(partitionProspectiveCaptureReports(targets).map(rows=>get({
  reports:rows,allowedHosts,policy,now,prospectiveClocks:true
 })));
 const sealedAt=now();
 if(!instant(sealedAt)||sealedAt<startedAt||sealedAt-startedAt>2*60_000)throw Error('Invalid or expired intake run');
 const batch={schema:INTAKE_SCHEMA,startedAt,sealedAt,targets:targets.map(r=>({url:r.url,reportKey:versionEvidenceKey(r)})),
  witnesses:results.flatMap(r=>r.records??[]),
  ...(retainedPolicy?{retainedRankedUrls:retainedUrls}:{}),
  ...(priorLeads?{priorLeadSelection:{sha256:priorLeads.sha256,priorCutoff:priorLeads.priorCutoff,reservedUrls}}:{})};
 return {batch,diagnostics:results.flatMap(r=>r.diagnostics??[]),versionClockDecisions:results.flatMap(r=>r.versionClockDecisions??[])};
}

// Re-evaluate the exact version and publisher clock at the replay boundary.
// An old summary, changed revision, repeated receipt or late batch is not evidence.
export function bindIntakeArticleEvidence({batch,reports,cutoff,retainedPolicy=null,priorityUrls=[],mentionPolicy=null,allowedHosts=null}){
 if(batch?.schema!==INTAKE_SCHEMA||!instant(cutoff)||!instant(batch.startedAt)||!instant(batch.sealedAt)||
  batch.startedAt>batch.sealedAt||batch.sealedAt-batch.startedAt>120000||batch.sealedAt>cutoff||
  !Array.isArray(batch.targets)||batch.targets.length>maxRecords||!Array.isArray(batch.witnesses)||batch.witnesses.length>maxRecords)
  throw Error('Intake batch is invalid or was not sealed by the edition cutoff');
 const retained=new Set(batch.retainedRankedUrls??[]),priorities=new Set(priorityUrls);
 if(retained.size&&(!retainedPolicy||!Number.isFinite(retainedPolicy.hours)||retainedPolicy.hours<=2||
   !Number.isInteger(retainedPolicy.limit)||retainedPolicy.limit<1||retainedPolicy.limit>=maxRecords||retained.size!==(batch.retainedRankedUrls??[]).length||
   retained.size>retainedPolicy.limit||[...retained].some(u=>!priorities.has(u))))
  throw Error('Retained capture must be independently authorized by ranked anchors');
 const routeHosts=allowedHosts?new Set(allowedHosts):null;
 const selected=new Map(),versions=new Map(),records=[],decisions=[],seen=new Set(),duplicated=new Set();
 for(const r of reports){if(versions.has(r.url))throw Error('Expected unique as-of report versions');versions.set(r.url,r);}
 for(const t of batch.targets){
  if(!t||typeof t.url!=='string'||typeof t.reportKey!=='string'||selected.has(t.url))throw Error('Ambiguous intake target');
  selected.set(t.url,t.reportKey);
 }
 for(const url of retained){
  const r=versions.get(url);
  if(!selected.has(url)||!r||!instant(r.publishedAt)||!instant(r.firstObservedAt)||
     r.publishedAt>r.firstObservedAt||r.firstObservedAt>=batch.startedAt-2*hour||
     r.publishedAt<batch.startedAt-retainedPolicy.hours*hour)throw Error('Invalid retained-ranked source clock or target');
 }
 for(const row of batch.witnesses){
  if(seen.has(row?.url))duplicated.add(row?.url);
  seen.add(row?.url);
 }
 for(const row of batch.witnesses){
  const url=row?.url,r=versions.get(url);
  const retainedClock=retained.has(url)&&r&&instant(r.publishedAt)&&
    r.publishedAt>=batch.startedAt-retainedPolicy.hours*hour&&r.firstObservedAt<batch.startedAt-2*hour;
  const bound=r?readBoundArticleClock(row,r,cutoff):null;
  const admitted=bound?.bound&&mentionPolicy?promoteScopedWeekdayWitness(row,bound,mentionPolicy):row;
  const why=duplicated.has(url)?'duplicate-receipt':
   !selected.has(url)||!r||selected.get(url)!==versionEvidenceKey(r)?'version-no-longer-current':
   !((retainedClock||r.firstObservedAt>=batch.startedAt-2*hour)&&r.firstObservedAt<=batch.startedAt&&
     row.observedAt>=batch.startedAt&&row.observedAt<=batch.sealedAt)?'outside-intake-clock-window':
   routeHosts&&!validPublisherRoute(row.sourceRoute,reportPublisherTarget(r,routeHosts)?.href,routeHosts)?'source-route-unverified':
   !bound?.bound?'source-version-not-bound':
   admitted.precision!=='dated-unit'?'facility-only':'admitted';
  decisions.push({url,reason:why});
  if(why==='admitted')records.push(admitted);
 }
 return {ledger:{version:ARTICLE_WITNESS_SCHEMA,records},decisions};
}

export async function readIntakeArticleEvidence({path,sha256,blocked=[],reports,cutoff}){
 if(!hash.test(sha256??''))throw Error('Require pinned SHA256 for private intake evidence');
 const actual=await realpath(path);
 if(blocked.map(p=>resolve(p)).some(p=>actual===p||actual.startsWith(p+sep)))throw Error('Intake evidence must be isolated from archive and publication paths');
 const st=await stat(actual);
 if(!st.isFile()||st.size>512000)throw Error('Intake evidence must be a bounded file');
 const bytes=await readFile(actual);
 if(bytes.length>512000||evidenceDigest(bytes)!==sha256)throw Error('Intake evidence digest mismatch');
 return bindIntakeArticleEvidence({batch:JSON.parse(bytes),reports,cutoff});
}
