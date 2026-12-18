// Real Git-pinned edition bytes materialized separately by the operator.
// Never create artificial news or mutate the rank ledger.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {reconcileAdmissionLedger,admissionIndex} from './admission-ledger.mjs';
import {projectEditionIntegrity} from './edition-integrity.mjs';
import {selectDistinctIssues} from '../../src/services/insightIssuePresentation.mjs';
const [archive,receiptPath,pairsArg]=process.argv.slice(2);
const pairs=Number(pairsArg);
if(!archive||!receiptPath||!Number.isInteger(pairs)||pairs<1)throw Error('Supply archive directory, output receipt and paired timing count');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const policy=await read('config/insight_ranked_briefing.json');
const entries=(await read(join(archive,'index.json'))).sort((a,b)=>a.referenceMs-b.referenceMs);
const history=[],results=[],timings=[],oracle=new Map();
let prior=null;
for(const item of entries){
 const path=join(archive,item.pin),m=await read(join(path,'manifest.json')),bytes=await readFile(join(path,'pool.json'));
 const pool=JSON.parse(bytes),ledger=await read(join(path,'rank-ledger.json'));
 const sha=createHash('sha256').update(bytes).digest('hex');
 assert.equal('candidates-'+sha+'.json',m.candidatePool.file);
 assert.equal(pool.referenceMs,m.referenceMs);
 const at=m.referenceMs,orders=JSON.stringify(ledger.editions);
 const previous=prior;
 history.push(...ledger.editions);
 for(const e of ledger.editions)for(const r of e.rows??[]){
  if(e.rankedAt>at||r.rank<1||r.rank>policy.candidateLimit||!Number.isFinite(r.source?.publishedAt)||r.source.publishedAt<=0||r.source.publishedAt>e.rankedAt)continue;
  const old=oracle.get(r.url)??Infinity;
  oracle.set(r.url,Math.min(old,r.source.publishedAt,e.rankedAt));
 }
 const args={decisionAt:at,candidateLimit:policy.candidateLimit};
 const incremental=reconcileAdmissionLedger({...args,rankLedger:ledger.editions,prior:previous});
 const full=reconcileAdmissionLedger({...args,rankLedger:history,prior:null});
 assert.deepEqual(incremental,full);
 prior=incremental;
 const project=admissions=>projectEditionIntegrity({candidates:pool.stories,rankLedger:ledger.editions,decisionAt:at,rankPolicy:policy,agePolicy:pool.agePolicy,registry:null,verifiedUpdates:[],admissions:admissionIndex(admissions)});
 const actual=project(incremental),expected=pool.stories.filter(r=>oracle.has(r.anchorUrl)&&at-oracle.get(r.anchorUrl)<=policy.editionIntegrity.normalHours*3600000).map(r=>r.id).sort();
 const actualIds=actual.ranked.map(r=>r.id).sort();
 assert.deepEqual(actualIds,expected);
 assert.equal(JSON.stringify(ledger.editions),orders);
 const selected=selectDistinctIssues(actual.ranked,policy.storyLimit);
 assert.ok(selected.every(r=>pool.stories.some(s=>s.id===r.id&&s.detail===r.detail)));
 results.push({pin:item.pin,referenceMs:at,poolSha256:sha,candidates:pool.stories.length,eligible:actual.ranked.length,excluded:actual.metrics.excluded,selected:selected.length,leadRetained:selected.some(r=>r.id===m.stories[0]?.id),mainOrderPreserved:true,independentRuleOracleComparisons:pool.stories.length,admissionCount:incremental.entries.length,verifiedGroups:actual.incident.verifiedEpisodes});
 const rounds=Math.floor(pairs/entries.length)+(results.length<=pairs%entries.length?1:0);
 for(let i=0;i<rounds;i++){
  let t=performance.now();const a=project(reconcileAdmissionLedger({...args,rankLedger:history,prior:null}));const coldMs=performance.now()-t;
  t=performance.now();const b=project(reconcileAdmissionLedger({...args,rankLedger:ledger.editions,prior:previous}));const incrementalMs=performance.now()-t;
  assert.deepEqual(a.ranked,b.ranked);timings.push({pin:item.pin,iteration:i,coldMs,incrementalMs,exactParity:true});
 }
}
const receipt={scope:'Actual frozen editions with no newly captured evidence. Independent deterministic eligibility rule, not human occurrence adjudications. Timings measure admission reconstruction plus editorial projection, not publisher or full semantic producer.',results,timings};
await writeFile(receiptPath,JSON.stringify(receipt,null,2));
console.log(JSON.stringify({editions:results.length,candidates:results.reduce((n,r)=>n+r.candidates,0),eligible:results.reduce((n,r)=>n+r.eligible,0),times:timings.length}));
