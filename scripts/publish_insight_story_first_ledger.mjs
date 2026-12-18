import {readFile,writeFile,readdir,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {sectionSourceSnapshot,archivedSectionSources} from './insight-story-first/sections-source-archive.mjs';
import {reconcileLedger} from './insight-story-first/ledger.mjs';
import {buildIndex} from './insight-story-first/retrieval.mjs';
import {acquisitionReceipt} from './insight-story-first/source-acquisition-basis.mjs';
const policy=JSON.parse(await readFile('config/insight_story_first.json','utf8'));
const arg=name=>{const at=process.argv.indexOf(name);return at<0?null:process.argv[at+1];};
const root=arg('--store')||'data/insight-story-first',source=arg('--source')||'public/newsdata';
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const optional=async path=>{try{return await read(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
const current=await read(join(source,'insight_latest.json'));
const snapshots=[current];
// Sections acquisition is original source evidence; its rank is computed separately.
let mainSnapshot=null;
try{mainSnapshot=await read(join(source,'sections_latest.json'));const sections=sectionSourceSnapshot(mainSnapshot);if(sections)snapshots.push(sections);}
catch(error){console.warn('[Insight producer] Sections source unavailable:',error.message);}
for(const name of (await readdir(source)).filter(n=>/^insight_20\d{2}-\d{2}-\d{2}\.json$/.test(n)).sort())snapshots.push(await read(join(source,name)));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const verified=async(name,pattern)=>{if(!pattern.test(name))throw Error('Invalid producer shard name');const value=await read(join(root,name));if(!name.endsWith(digest(value)+'.json'))throw Error('Producer shard checksum mismatch: '+name);return value;};
let priorRecords=[],priorIndex=null;
try{const prior=await optional(join(root,'manifest.json'));if(prior){priorRecords=await Promise.all(prior.shards.map(name=>verified(name,/^20\d{2}-\d{2}-\d{2}-[a-f0-9]{64}\.json$/)));priorIndex=await verified(prior.index,/^index-[a-f0-9]{64}\.json$/);}}catch(error){console.warn('[Insight producer] Rebuilding from original dated archive:',error.message);priorRecords=[];priorIndex=null;}
if(!current.fetchedAt||!Array.isArray(current.stories)||!current.stories.length)throw Error('No original dated acquisition; preserve previous complete publication');
const referenceMs=Math.max(...snapshots.map(s=>Number(s.fetchedAt)||0));
const archived=await archivedSectionSources(process.env.INSIGHT_RANK_ARCHIVE,referenceMs,policy.historyHours);
for(const w of archived.warnings)console.warn('[Insight source archive]',w.file,w.message);
snapshots.push(...archived.snapshots);
const ledger=reconcileLedger(snapshots,priorRecords.flat(),referenceMs,policy.historyHours);
if(!ledger.records.length)throw Error('No retained source reports; preserve previous complete publication');
const index=buildIndex(ledger.records,priorIndex,policy);
const groups=new Map();for(const record of ledger.records){const day=new Date(record.versions.at(-1).publishedAt).toISOString().slice(0,10);if(!groups.has(day))groups.set(day,[]);groups.get(day).push(record);}
await mkdir(root,{recursive:true});
const write=async(name,value)=>{const path=join(root,name);await writeFile(path+'.tmp',JSON.stringify(value));await rename(path+'.tmp',path);};
const shards=[];for(const [day,records] of [...groups].sort(([a],[b])=>a.localeCompare(b))){const name=day+'-'+digest(records)+'.json';await write(name,records);shards.push(name);}
const persistentIndex={policyKey:index.policyKey,documents:index.documents};
const indexName='index-'+digest(persistentIndex)+'.json';await write(indexName,persistentIndex);
await write('manifest.json',{version:1,referenceMs,sourceAcquisitions:{native:acquisitionReceipt(current),main:acquisitionReceipt(mainSnapshot)},shards,index:indexName,metrics:ledger.metrics,indexMetrics:index.metrics,archivedSectionEditions:archived.snapshots.length});
// The checked-in producer store is not part of public/; the reader must never download it.
// Remove superseded shards only after the new manifest is complete.
const {unlink}=await import('node:fs/promises');const keep=new Set([...shards,indexName,'manifest.json']);for(const name of await readdir(root))if(/^(20\d{2}-\d{2}-\d{2}|index)-[a-f0-9]{64}\.json$/.test(name)&&!keep.has(name))await unlink(join(root,name));
console.log(JSON.stringify({ledger:ledger.metrics,index:index.metrics,archivedSectionEditions:archived.snapshots.length}));
