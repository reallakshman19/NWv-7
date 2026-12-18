// Private shadow intake. No ranking or publication state is written here.
import {createHash} from 'node:crypto';
import {readFile,stat,realpath} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {ARTICLE_WITNESS_SCHEMA,versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {partitionProspectiveCaptureReports} from './prospective-ranked-capture.mjs';
import {readBoundArticleClock} from './prospective-source-clocks.mjs';

export const INTAKE_SCHEMA='article-intake-v1';
const hour=3600000,maxRecords=40,hash=/^[a-f0-9]{64}$/u;
const instant=n=>Number.isSafeInteger(n)&&n>0;
export const evidenceDigest=bytes=>createHash('sha256').update(bytes).digest('hex');

export function intakeCandidates({reports,start,allowedHosts}){
 if(!instant(start)||!Array.isArray(allowedHosts)||!allowedHosts.length||allowedHosts.length>40||
   allowedHosts.some(h=>typeof h!=='string'||!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/u.test(h)))throw Error('Expected a bounded HTTPS publisher roster and intake clock');
 const hosts=new Set(allowedHosts),seen=new Set(),byHost=new Map();
 for(const r of reports){
  if(seen.has(r.url))throw Error('Expected unique source versions at intake');
  seen.add(r.url);
  if(!instant(r.firstObservedAt)||r.firstObservedAt>start||r.firstObservedAt<start-2*hour)continue;
  let u;try{u=new URL(r.url)}catch{continue}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts.has(u.hostname))continue;
  const family=u.hostname.replace(/^www\./u,'');
  if(!byHost.has(family))byHost.set(family,[]);
  byHost.get(family).push(r);
 }
 const order=(a,b)=>b.firstObservedAt-a.firstObservedAt||(a.url<b.url?-1:a.url>b.url?1:0);
 const queues=[...byHost].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,rows])=>rows.sort(order).slice(0,8));
 const out=[];
 for(let i=0;i<8;i++)for(const queue of queues)if(queue[i]&&out.length<maxRecords)out.push(queue[i]);
 return out;
}

export async function captureIntakeArticleEvidence({reports,allowedHosts,policy,now=Date.now,capture}){
 const startedAt=now(),targets=intakeCandidates({reports,start:startedAt,allowedHosts});
 const get=capture??(await import('./article-witness-capture.mjs')).captureArticleWitnesses;
 const results=await Promise.all(partitionProspectiveCaptureReports(targets).map(rows=>get({
  reports:rows,allowedHosts,policy,now,prospectiveClocks:true
 })));
 const sealedAt=now();
 if(!instant(sealedAt)||sealedAt<startedAt||sealedAt-startedAt>2*60_000)throw Error('Invalid or expired intake run');
 const batch={schema:INTAKE_SCHEMA,startedAt,sealedAt,targets:targets.map(r=>({url:r.url,reportKey:versionEvidenceKey(r)})),
  witnesses:results.flatMap(r=>r.records??[])};
 return {batch,diagnostics:results.flatMap(r=>r.diagnostics??[])};
}

// Re-evaluate the exact version and publisher clock at the replay boundary.
// An old summary, changed revision, repeated receipt or late batch is not evidence.
export function bindIntakeArticleEvidence({batch,reports,cutoff}){
 if(batch?.schema!==INTAKE_SCHEMA||!instant(cutoff)||!instant(batch.startedAt)||!instant(batch.sealedAt)||
  batch.startedAt>batch.sealedAt||batch.sealedAt-batch.startedAt>120000||batch.sealedAt>cutoff||
  !Array.isArray(batch.targets)||batch.targets.length>maxRecords||!Array.isArray(batch.witnesses)||batch.witnesses.length>maxRecords)
  throw Error('Intake batch is invalid or was not sealed by the edition cutoff');
 const selected=new Map(),versions=new Map(),records=[],decisions=[],seen=new Set(),duplicated=new Set();
 for(const r of reports){if(versions.has(r.url))throw Error('Expected unique as-of report versions');versions.set(r.url,r);}
 for(const t of batch.targets){
  if(!t||typeof t.url!=='string'||typeof t.reportKey!=='string'||selected.has(t.url))throw Error('Ambiguous intake target');
  selected.set(t.url,t.reportKey);
 }
 for(const row of batch.witnesses){
  if(seen.has(row?.url))duplicated.add(row?.url);
  seen.add(row?.url);
 }
 for(const row of batch.witnesses){
  const url=row?.url,r=versions.get(url);
  const why=duplicated.has(url)?'duplicate-receipt':
   !selected.has(url)||!r||selected.get(url)!==versionEvidenceKey(r)?'version-no-longer-current':
   !(r.firstObservedAt>=batch.startedAt-2*hour&&r.firstObservedAt<=batch.startedAt&&
     row.observedAt>=batch.startedAt&&row.observedAt<=batch.sealedAt)?'outside-intake-clock-window':
   !readBoundArticleClock(row,r,cutoff)?.bound?'source-version-not-bound':
   row.precision!=='dated-unit'?'facility-only':'admitted';
  decisions.push({url,reason:why});
  if(why==='admitted')records.push(row);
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
