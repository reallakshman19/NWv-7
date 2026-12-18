// Raw actual publisher response custody, then source version/route binding.
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {nativeAcquisitionBasis} from './source-acquisition-basis.mjs';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {bindFeedIncidentEvidence} from '../news-intelligence/feed-incident-evidence.mjs';
import {verifyNativeFeedBatch,nativeEntryDigest} from '../news-intelligence/feed-byte-custody.mjs';
const [store,source,out]=process.argv.slice(2);
if(!store||!source||!out)throw Error('Actual source snapshot, ledger and receipt required');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const path=join(source,'insight_feed_evidence.json');
const m=await read(join(store,'manifest.json')),raw=await read(path),audit=await read(join(store,'edition-integrity-audit.json'));
const reports=projectLedgerAt(await Promise.all(m.shards.map(s=>read(join(store,s)))),m.referenceMs,120);
const basis=nativeAcquisitionBasis(m,await read(join(source,'insight_latest.json')),await read(join(source,'sections_latest.json')));
assert.ok(basis.sourceReferenceMs,'Bound native acquisition required');
const feedConfig=await read('config/insight_sources.json');
const args={reports,sourceReferenceMs:basis.sourceReferenceMs,decisionAt:audit.decisionAt,feedConfig,
 sourcePolicy:(await read('config/insight_ranked_briefing.json')).editionIntegrity,mentionPolicy:(await read('config/news_intelligence.json')).mentionPolicy};
const batch=await verifyNativeFeedBatch(path,basis.sourceReferenceMs,feedConfig),actual=bindFeedIncidentEvidence({...args,batch});
const proof=actual.verifiedVersions[0];
assert.ok(proof&&batch.metrics.verified>0,'Actual native baseline required');
const first=raw.records.find(r=>nativeEntryDigest(r)===proof.entryDigest);
const body=raw.sources.find(b=>b.feedSha256===first.feedSha256&&b.feedUrl===first.feedUrl&&b.observedAt===first.observedAt);
assert.ok(body);
const miniature={version:2,sourceReferenceMs:raw.sourceReferenceMs,records:[first],sources:[body]};
const dir=await mkdtemp(join(tmpdir(),'native-byte-controls-')),file=join(dir,'evidence.json'),checks=[];
async function verify(data){await writeFile(file,JSON.stringify(data));return verifyNativeFeedBatch(file,basis.sourceReferenceMs,feedConfig);}
try{
 const baseline=await verify(miniature);
 assert.equal(baseline.records.length,1);
 async function reject(name,edit,reason){
  const data=structuredClone(miniature);edit(data);
  const result=await verify(data);assert.equal(result.records.length,0,name);
  if(reason)assert.equal(result.decisions[0]?.reason,reason,name);
  checks.push({name,passed:true,reason:result.decisions[0]?.reason??result.warning});
 }
 await reject('raw body modified',d=>{const b=Buffer.from(d.sources[0].bytesBase64,'base64');b[0]^=1;d.sources[0].bytesBase64=b.toString('base64');},'body-unverified');
 await reject('entry position invalid',d=>d.records[0].feedPosition=-1,'entry-position');
 await reject('title altered',d=>d.records[0].title+=' revised','entry-mismatch');
 await reject('publication clock altered',d=>d.records[0].publishedAt+=1000,'entry-mismatch');
 await reject('complete text altered',d=>d.records[0].text+=' revised','entry-mismatch');
 await reject('different acquisition reference',d=>d.sourceReferenceMs+=1);
 await reject('duplicate custody body',d=>d.sources.push(d.sources[0]),'body-unverified');
 for(const [name,edit,reason] of [
  ['route substitution',r=>r.resolvedUrl='https://invalid.example/feed','source-route-unverified'],
  ['post-seal clock',r=>r.observedAt=args.decisionAt+1,'source-version-or-clock'],
  ['forged entry digest',r=>r.entryDigest='0'.repeat(64),'native-byte-custody-unverified']]){
  const r=structuredClone(baseline.records[0]);edit(r);if(name!=='forged entry digest')r.entryDigest=nativeEntryDigest(r);
  const result=bindFeedIncidentEvidence({...args,batch:{...baseline,records:[r]}});
  assert.equal(result.verifiedVersions.length,0);assert.equal(result.decisions[0].reason,reason);checks.push({name,passed:true,reason});
 }
 await writeFile(out,JSON.stringify({scope:'Actual native response bytes; controlled custody interventions, not incident admission positives.',actual,checks},null,2));
 console.log(JSON.stringify({metrics:actual.metrics,checks:checks.length}));
}finally{await rm(dir,{recursive:true,force:true});}
