import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {versionEvidenceKey} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {intakeCandidates,intakeSelection,captureIntakeArticleEvidence,bindIntakeArticleEvidence,readIntakeArticleEvidence,readPriorIntakeLeads,evidenceDigest} from './ingest-article-evidence.mjs';
import {readProspectiveClockReceipt} from './prospective-source-clocks.mjs';

const first='2026-12-18T00:01:00+00:00',pub=Date.parse(first),startedAt=pub+2000,href='https://paper.example/first';
const report={url:href,publishedAt:pub,firstObservedAt:pub+1000,title:'Mine explosion',summary:'A report'};
const key=versionEvidenceKey(report),pageSha256='a'.repeat(64);
const row={url:href,precision:'dated-unit',observedAt:startedAt+500,articlePublishedAt:pub,reportKey:key,pageSha256,spans:['An independent source paragraph.'],
 versionClock:{url:href,reportKey:key,capturedAt:startedAt+500,pageSha256,
 firstPublished:first,lastModified:first,provenance:'canonical-structured-article-clocks'}};
const sealedAt=startedAt+1000;
const input=(witnesses=[row])=>({batch:{schema:'article-intake-v1',startedAt,sealedAt,targets:[{url:href,reportKey:key}],witnesses},reports:[report],cutoff:sealedAt});
test('round-robin across publisher families is bounded, order-independent, and never reads late or unmatched sources',()=>{
 const rows=Array.from({length:20},(_,i)=>({...report,url:'https://paper.example/'+i}));
 rows.push({...report,url:'https://www.paper.example/another'},{...report,url:'https://second.example/first'},
 {...report,url:'https://third.example/future',firstObservedAt:startedAt+1},{...report,url:'https://untargeted.example/ignored'});
 const args={start:startedAt,allowedHosts:['paper.example','www.paper.example','second.example','third.example']};
 const actual=intakeCandidates({...args,reports:rows});
 assert.equal(actual.length,9); assert.equal(actual[1].url,'https://second.example/first');
 assert.deepEqual(intakeCandidates({...args,reports:[...rows].reverse()}),actual);
 assert.throws(()=>intakeCandidates({...args,reports:[report,report]}),/unique/);
});
test('capture reuses strict public adapter and stamps bounded real batch clocks',async()=>{
 let calls=0;
 const capture=async a=>{calls++;assert.equal(a.prospectiveClocks,true);assert.deepEqual(a.reports,[report]);return {records:[row],diagnostics:[]};};
 const clocks=[startedAt,sealedAt];
 const result=await captureIntakeArticleEvidence({reports:[report],allowedHosts:['paper.example'],policy:{},capture,now:()=>clocks.shift()});
 assert.equal(calls,1);
 assert.deepEqual(result.batch,input().batch);
 assert.equal(bindIntakeArticleEvidence({...input(),batch:result.batch}).ledger.records.length,1);
});
test('old edition cannot see a later batch and a changed report cannot inherit it',()=>{
 assert.throws(()=>bindIntakeArticleEvidence({...input(),cutoff:sealedAt-1}),/cutoff/);
 const changed=bindIntakeArticleEvidence({...input(),reports:[{...report,summary:'Changed title or body at source'}]});
 assert.deepEqual(changed.ledger.records,[]);
 assert.equal(changed.decisions[0].reason,'version-no-longer-current');
});
test('facility-only, duplicate, later revision and clock/hash rebinding do not qualify',()=>{
 for(const [rows,reason] of [
  [[{...row,precision:'facility-only'}],'facility-only'],[[row,row],'duplicate-receipt'],
  [[{...row,versionClock:{...row.versionClock,lastModified:'2026-12-18T00:01:02+00:00'}}],'source-version-not-bound'],
  [[{...row,pageSha256:'b'.repeat(64)}],'source-version-not-bound'],
  [[{...row,observedAt:sealedAt+1}],'outside-intake-clock-window']
 ]){
  const r=bindIntakeArticleEvidence(input(rows));
  assert.equal(r.ledger.records.length,0);assert.equal(r.decisions[0].reason,reason);
 }
});
test('old prospective route stays strictly after archive and cannot use intake as backdated evidence',()=>{
 assert.equal(readProspectiveClockReceipt(row,report,startedAt,sealedAt).bound,true);
 assert.equal(readProspectiveClockReceipt(row,report,sealedAt,sealedAt),null);
});
test('private receipt verifies bytes and rejects symlink into blocked tree',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'intake-test-'));
 try{
  const actual=join(dir,'real'),alias=join(dir,'alias'),bytes=Buffer.from(JSON.stringify(input().batch));
  await writeFile(actual,bytes);await symlink(actual,alias);
  const args={path:alias,sha256:evidenceDigest(bytes),reports:[report],cutoff:sealedAt};
  assert.equal((await readIntakeArticleEvidence(args)).ledger.records.length,1);
  await assert.rejects(()=>readIntakeArticleEvidence({...args,sha256:'e'.repeat(64)}),/digest mismatch/);
  await assert.rejects(()=>readIntakeArticleEvidence({...args,blocked:[actual]}),/isolated/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('reserve exact newly revised leads without expanding total or per-family capture limits',()=>{
 const families=['a','b','c','d','e','f','g','h'];
 const rows=families.flatMap(h=>Array.from({length:12},(_,i)=>({
  ...report,url:'https://'+h+'.example/'+i,firstObservedAt:startedAt-10+i%5
 })));
 const leads=[...rows.slice(0,9),rows[12]];
 const priorLeads={priorCutoff:startedAt-50,leadUrls:leads.map(r=>r.url)};
 const args={reports:rows,start:startedAt,allowedHosts:families.map(h=>h+'.example'),priorLeads};
 const result=intakeSelection(args);
 assert.deepEqual(result.reservedUrls,[...leads.slice(0,8),leads.at(-1)].map(r=>r.url));
 assert.equal(result.targets.length,40);
 assert.equal(new Set(result.targets.map(r=>r.url)).size,40);
 assert.equal(result.targets.filter(r=>new URL(r.url).hostname==='a.example').length,8);
 assert.equal(result.targets.filter(r=>!result.reservedUrls.includes(r.url)).length,31);
 assert.deepEqual(intakeSelection({...args,reports:[...rows].reverse()}),result);
});
test('unchanged, future, non-roster or alternate reports cannot take a reserved slot',()=>{
 const old={...report,url:'https://paper.example/old',firstObservedAt:startedAt-300};
 const revised={...report,url:'https://paper.example/revised',firstObservedAt:startedAt-10};
 const future={...report,url:'https://paper.example/future',firstObservedAt:startedAt+5};
 const external={...report,url:'https://other.example/lead',firstObservedAt:startedAt-10};
 const alt={...report,url:'https://paper.example/alternate',firstObservedAt:startedAt-5};
 const result=intakeSelection({reports:[old,alt,revised,future,external],start:startedAt,allowedHosts:['paper.example'],
   priorLeads:{priorCutoff:startedAt-200,leadUrls:[old.url,revised.url,future.url,external.url]}});
 assert.deepEqual(result.reservedUrls,[revised.url]);
 assert.deepEqual(result.targets.map(r=>r.url),[revised.url,alt.url,old.url]);
});
test('prior reader bytes, earlier cutoff, and visible leads are all required',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'intake-prior-'));
 try{
  const path=join(dir,'prior'),b=Buffer.from(JSON.stringify({version:1,referenceMs:startedAt-100,
   stories:[{id:'a',anchorUrl:href,alternateBriefings:[{id:'alt',anchorUrl:'https://paper.example/alternate'}]}]}));
  await writeFile(path,b);
  const args={path,sha256:evidenceDigest(b),newCutoff:startedAt};
  assert.deepEqual((await readPriorIntakeLeads(args)).leadUrls,[href]);
  await assert.rejects(()=>readPriorIntakeLeads({...args,newCutoff:startedAt-100}),/strictly older/);
  await assert.rejects(()=>readPriorIntakeLeads({...args,sha256:'0'.repeat(64)}),/digest mismatch/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
