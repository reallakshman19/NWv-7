import {readFile,writeFile,readdir,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {reconcileLedger} from './insight-story-first/ledger.mjs';
import {buildIndex} from './insight-story-first/retrieval.mjs';
const policy=JSON.parse(await readFile('config/insight_story_first.json','utf8'));
const root='data/insight-story-first',source='public/newsdata';
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const optional=async path=>{try{return await read(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
const current=await read(join(source,'insight_latest.json'));
const snapshots=[current];
for(const name of (await readdir(source)).filter(n=>/^insight_20\d{2}-\d{2}-\d{2}\.json$/.test(n)).sort())snapshots.push(await read(join(source,name)));
const prior=await optional(join(root,'manifest.json'));
const priorRecords=prior?await Promise.all(prior.shards.map(name=>read(join(root,name)))):[];
const priorIndex=prior?await read(join(root,prior.index)):null;
const ledger=reconcileLedger(snapshots,priorRecords.flat(),current.fetchedAt,policy.historyHours);
const index=buildIndex(ledger.records,priorIndex,policy);
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const groups=new Map();for(const record of ledger.records){const day=new Date(record.versions.at(-1).publishedAt).toISOString().slice(0,10);if(!groups.has(day))groups.set(day,[]);groups.get(day).push(record);}
await mkdir(root,{recursive:true});
const write=async(name,value)=>{const path=join(root,name);await writeFile(path+'.tmp',JSON.stringify(value));await rename(path+'.tmp',path);};
const shards=[];for(const [day,records] of [...groups].sort(([a],[b])=>a.localeCompare(b))){const name=day+'-'+digest(records)+'.json';await write(name,records);shards.push(name);}
const persistentIndex={policyKey:index.policyKey,documents:index.documents};
const indexName='index-'+digest(persistentIndex)+'.json';await write(indexName,persistentIndex);
await write('manifest.json',{version:1,referenceMs:current.fetchedAt,shards,index:indexName,metrics:ledger.metrics,indexMetrics:index.metrics});
// The checked-in producer store is not part of public/; the reader must never download it.
// Remove superseded shards only after the new manifest is complete.
const {unlink}=await import('node:fs/promises');const keep=new Set([...shards,indexName,'manifest.json']);for(const name of await readdir(root))if(/^(20\d{2}-\d{2}-\d{2}|index)-[a-f0-9]{64}\.json$/.test(name)&&!keep.has(name))await unlink(join(root,name));
console.log(JSON.stringify({ledger:ledger.metrics,index:index.metrics}));
