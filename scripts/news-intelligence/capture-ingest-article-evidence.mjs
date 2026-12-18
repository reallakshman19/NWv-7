// Run once on a private copy of the just-acquired ledger, before ranking.
import {readFile,writeFile,realpath} from 'node:fs/promises';
import {basename,dirname,join,resolve,sep} from 'node:path';
import {parseArgs} from 'node:util';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {captureIntakeArticleEvidence,evidenceDigest,readPriorIntakeLeads} from './ingest-article-evidence.mjs';

const {values:v}=parseArgs({options:{
 store:{type:'string'},out:{type:'string'},hosts:{type:'string'},'manifest-sha256':{type:'string'},
 'prior-reader':{type:'string'},'prior-reader-sha256':{type:'string'}
}});
if(!v.store||!v.out||!v.hosts||!/^[a-f0-9]{64}$/u.test(v['manifest-sha256']??''))throw Error('Copy the ledger and specify its digest, bounded publisher roster and private evidence file');
const store=await realpath(v.store),out=join(await realpath(dirname(v.out)),basename(v.out));
const roots=['public','data'].map(p=>resolve(p)),inside=(x,r)=>x===r||x.startsWith(r+sep);
if(roots.some(p=>inside(store,p)||inside(out,p))||inside(out,store))throw Error('Capture requires isolated inputs and output');
const bytes=await readFile(join(store,'manifest.json'));
if(evidenceDigest(bytes)!==v['manifest-sha256'])throw Error('Acquisition ledger digest mismatch');
const manifest=JSON.parse(bytes),suffix=/^\d{4}-\d{2}-\d{2}-([a-f0-9]{64})\.json$/u;
if(!Array.isArray(manifest.shards)||manifest.shards.length>14||new Set(manifest.shards).size!==manifest.shards.length||
 !Number.isSafeInteger(manifest.referenceMs)||manifest.referenceMs>Date.now()||Date.now()-manifest.referenceMs>2*3600000)
 throw Error('Expected a freshly acquired ledger');
const shards=await Promise.all(manifest.shards.map(async file=>{
 const expected=typeof file==='string'&&file.match(suffix)?.[1];
 if(!expected)throw Error('Invalid shard pointer');
 const actual=await realpath(join(store,file));
 if(!inside(actual,store))throw Error('Shard resolved outside private ledger');
 const data=await readFile(actual);
 if(evidenceDigest(data)!==expected)throw Error('Acquisition shard digest mismatch');
 return JSON.parse(data);
}));
if(Boolean(v['prior-reader'])!==Boolean(v['prior-reader-sha256']))throw Error('Supply prior reader file and digest together');
const priorLeads=v['prior-reader']?await readPriorIntakeLeads({path:v['prior-reader'],sha256:v['prior-reader-sha256'],newCutoff:manifest.referenceMs}):null;
const config=JSON.parse(await readFile('config/news_intelligence.json','utf8'));
const result=await captureIntakeArticleEvidence({reports:projectLedgerAt(shards,manifest.referenceMs,48),
 allowedHosts:v.hosts.split(','),policy:config.mentionPolicy,priorLeads});
const encoded=Buffer.from(JSON.stringify(result.batch));
await writeFile(out,encoded,{flag:'wx',mode:0o600});
console.log(JSON.stringify({sha256:evidenceDigest(encoded),targets:result.batch.targets.length,
 captured:result.batch.witnesses.length,datedUnit:result.batch.witnesses.filter(r=>r.precision==='dated-unit').length,
 startedAt:result.batch.startedAt,sealedAt:result.batch.sealedAt,
 ...(priorLeads?{reservedLeads:result.batch.priorLeadSelection.reservedUrls.length,
 reservedOutcomes:result.diagnostics.filter(r=>result.batch.priorLeadSelection.reservedUrls.includes(r.url)).map(r=>r.status)}:{}),
 outcomes:result.diagnostics.reduce((counts,r)=>({...counts,[r.status]:(counts[r.status]??0)+1}),{})}));
