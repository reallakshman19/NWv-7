// Actual status and manifest receipts from two parallel edition seals.
// Clock and failure alterations below are deliberate falsifiers only.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {validEditionStatus,editionStatusClock,compareEditionStatus,classifyEditionFreshness} from '../../src/services/newsIntelligence/editionFreshness.mjs';
const [older,newer,out]=process.argv.slice(2);
const read=async(d,n)=>JSON.parse(await readFile(join(d,n),'utf8'));
const a=await read(older,'status.json'),b=await read(newer,'status.json');
const manifest=await read(newer,'manifest.json'),readerDigest=createHash('sha256').update(await readFile(join(newer,'manifest.json'))).digest('hex');
const base={status:b,manifest,readerDigest,observedAt:Math.max(a.checkedAt,b.checkedAt)+1,maxAgeHours:6};
const checks=[];
const check=(name,ok)=>{assert.ok(ok,name);checks.push({name,passed:true});};
check('actual receipts valid',validEditionStatus(a)&&validEditionStatus(b));
check('actual newer generation checked earlier',b.manifestReferenceMs>a.manifestReferenceMs&&b.checkedAt<a.checkedAt);
check('newer actual status wins despite earlier check',editionStatusClock(b)>editionStatusClock(a)&&compareEditionStatus(b,a)>0);
check('late old generation cannot displace newest',compareEditionStatus({...a,checkedAt:b.checkedAt+100000},b)<0);
check('same generation later acquisition failure remains visible',compareEditionStatus({...b,checkedAt:b.checkedAt+1000,acquisitionOutcome:'failure'},b)>0);
check('actual served digest verified',classifyEditionFreshness(base).reader==='current');
check('old status cannot certify newer digest',classifyEditionFreshness({...base,status:a}).reader==='unknown');
check('unpublished newer successful acquisition is stale publication',classifyEditionFreshness({...base,status:{...b,nativeAcquiredAt:b.manifestReferenceMs+1}}).publication==='stale');
check('acquisition failure distinct from reader',classifyEditionFreshness({...base,status:{...b,acquisitionOutcome:'failure'}}).acquisition==='stale'&&classifyEditionFreshness({...base,status:{...b,acquisitionOutcome:'failure'}}).reader==='current');
check('projection failure distinct from reader',classifyEditionFreshness({...base,status:{...b,projectionOutcome:'failure'}}).publication==='stale'&&classifyEditionFreshness({...base,status:{...b,projectionOutcome:'failure'}}).reader==='current');
check('wrong digest not certified',classifyEditionFreshness({...base,readerDigest:a.manifestSha256}).reader==='stale');
await writeFile(out,JSON.stringify({scope:'Actual two producer status files, manifest bytes and controlled clock/failure interventions',older:a,newer:b,checks},null,2));
console.log(JSON.stringify({checks:checks.length,checkedAtReversalMs:a.checkedAt-b.checkedAt}));
