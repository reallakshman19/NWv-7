// Use exact real acquisitions to falsify a combined-clock or substituted
// source identity; controlled mutations never become publication data.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {nativeAcquisitionBasis} from './source-acquisition-basis.mjs';
import {verifyNativeFeedBatch} from '../news-intelligence/feed-byte-custody.mjs';
const [store,source,out]=process.argv.slice(2);
if(!store||!source||!out)throw Error('Actual two-lane ledger and source snapshot required');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const m=await read(join(store,'manifest.json')),native=await read(join(source,'insight_latest.json')),main=await read(join(source,'sections_latest.json'));
const config=await read('config/insight_sources.json'),b=nativeAcquisitionBasis(m,native,main),checks=[];
const check=(name,value)=>{assert.ok(value,name);checks.push({name,passed:true});};
check('actual two-lane digest-bound acquisition',b.mode==='bound'&&b.sourceReferenceMs===native.fetchedAt);
check('actual Main and native acquisitions have distinct clocks',native.fetchedAt!==main.fetchedAt);
const real=await verifyNativeFeedBatch(join(source,'insight_feed_evidence.json'),b.sourceReferenceMs,config);
check('same actual native feed bytes bind to its own clock',real.metrics.verified>0);
const wrong=await verifyNativeFeedBatch(join(source,'insight_feed_evidence.json'),main.fetchedAt,config);
check('Main clock cannot stand in for native feed clock',wrong.records.length===0&&Boolean(wrong.warning));
const invalid=(name,n,s,manifest=m)=>check(name,nativeAcquisitionBasis(manifest,n,s).mode==='unavailable');
invalid('same native clock but altered actual payload',{...native,contentHash:native.contentHash+'changed'},main);
invalid('same Main clock but altered actual payload',native,{...main,contentHash:main.contentHash+'changed'});
invalid('native clock ahead of ledger',{...native,fetchedAt:m.referenceMs+1},main);
invalid('missing native acquisition',null,main);
invalid('swapped actual source lanes',main,native);
if(m.referenceMs!==native.fetchedAt)invalid('legacy combined reference cannot bind different native acquisition',native,main,{...m,sourceAcquisitions:undefined});
await writeFile(out,JSON.stringify({scope:'Actual native and Main inputs; altered payloads are negative controls, not published editions',basis:b,verified:real.metrics,checks},null,2));
console.log(JSON.stringify({nativeAt:b.sourceReferenceMs,mainAt:main.fetchedAt,ledgerAt:m.referenceMs,verified:real.metrics.verified,checks:checks.length}));
