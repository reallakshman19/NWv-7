// Replay a withheld cohort from real retained reports. No fabricated content,
// dates, URLs or labels. The archive clock is fixed for controlled comparison.
import {readFile,writeFile,mkdir,mkdtemp,cp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {buildIndex} from './retrieval.mjs';
import {digest} from './incremental-cache.mjs';
const [fullStore,source,out,countArg]=process.argv.slice(2);
const count=Number(countArg);
if(!fullStore||!source||!out||!Number.isInteger(count)||count<1)throw Error('Explicit store, source, evidence path and cohort count required');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const write=(path,value)=>writeFile(path,JSON.stringify(value));
const policy=await read('config/insight_story_first.json');
const full=await read(join(fullStore,'manifest.json'));
const semantic=await read(join(fullStore,'semantic-index.json'));
const records=(await Promise.all(full.shards.map(name=>read(join(fullStore,name))))).flat();
const report={scope:'controlled withheld cohort of genuine retained source reports, not observed live arrival',available:records.length,requested:count,referenceMs:full.referenceMs,stages:{},checks:{}};
await mkdir(out,{recursive:true});
if(records.length<=count){
 report.unavailable='Insufficient genuine reports';await write(join(out,'incremental-replay.json'),report);console.log(JSON.stringify(report));process.exit(0);
}
const temp=await mkdtemp(join(tmpdir(),'insight-incremental-')),store=join(temp,'store'),reader=join(temp,'reader'),control=join(temp,'control'),controlReader=join(temp,'control-reader');
const held=[...records].sort((a,b)=>b.versions[0].firstObservedAt-a.versions[0].firstObservedAt||a.url.localeCompare(b.url)).slice(0,count);
const heldUrls=new Set(held.map(r=>r.url));
const initial=records.filter(r=>!heldUrls.has(r.url));
const run=(name,program,args)=>{
 const at=performance.now(),text=execFileSync(program,args,{encoding:'utf8',maxBuffer:16*1024*1024});
 const lines=text.trim().split('\n');let data=null;
 for(let i=lines.length-1;i>=0;i--){try{data=JSON.parse(lines[i]);break;}catch{}}
 report.stages[name]={elapsedMs:Math.round(performance.now()-at),result:data};
 return data;
};
const incAnchorUrls=audit=>{const latest=Math.max(...audit.anchors.map(a=>a.rankedAt||0));return audit.anchors.filter(a=>(a.rankedAt||0)===latest).map(a=>a.anchorUrl);};
const publish=(name,where,dest)=>run(name,process.execPath,['scripts/publish_insight_story_first_reader.mjs','--store',where,'--source',source,'--output',dest]);
try{
 await mkdir(store,{recursive:true});
 const groups=new Map();
 for(const record of initial){const day=new Date(record.versions.at(-1).publishedAt).toISOString().slice(0,10);if(!groups.has(day))groups.set(day,[]);groups.get(day).push(record);}
 const shards=[];
 for(const [day,rows] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
  const name=day+'-'+digest(rows)+'.json';await write(join(store,name),rows);shards.push(name);
 }
 const index=buildIndex(initial,null,policy),persisted={policyKey:index.policyKey,documents:index.documents},indexName='index-'+digest(persisted)+'.json';
 await write(join(store,indexName),persisted);
 await write(join(store,'manifest.json'),{version:1,referenceMs:full.referenceMs,shards,index:indexName,metrics:{urls:initial.length},indexMetrics:index.metrics});
 // Seed only genuine vectors already computed for the retained cohort.
 const documents=Object.fromEntries(Object.entries(semantic.documents).filter(([url])=>!heldUrls.has(url)));
 const keys=new Set(Object.values(documents)),vectors=Object.fromEntries(Object.entries(semantic.vectors).filter(([key])=>keys.has(key)));
 await write(join(store,'semantic-index.json'),{...semantic,ledgerIndex:indexName,documents,vectors});
 publish('initial_projection',store,reader);
 await cp(reader,controlReader,{recursive:true});
 const start=performance.now();
 const ledger=run('incremental_ledger',process.execPath,['scripts/publish_insight_story_first_ledger.mjs','--store',store,'--source',source]);
 const embeddings=run('incremental_embeddings','python',['scripts/insight-story-first/semantic_embeddings.py','--store',store]);
 const updated=await read(join(store,'manifest.json'));
 await mkdir(control,{recursive:true});
 for(const name of ['manifest.json',...updated.shards,updated.index,'semantic-index.json'])await cp(join(store,name),join(control,name));
 const incremental=publish('incremental_projection',store,reader);
 report.incrementalTotalMs=Math.round(performance.now()-start);
 publish('full_control_projection',control,controlReader);
 // Same actual corpus and anchor set: compare score-enabled vs score-disabled
 // retrieval in-process, without counting unrelated workflow setup time.
 const {compareSemanticCache}=await import('./semantic-cache-comparison.mjs');
 report.semanticComparison=await compareSemanticCache(store,incAnchorUrls(await read(join(store,'relationship-audit.json'))),policy,30);
 const bytes=(await import('node:fs/promises')).stat;
 report.semanticComparison.persistedBytes=(await bytes(join(store,'semantic-score-cache.json'))).size;
 report.cacheBytes=Object.fromEntries(await Promise.all(['editorial-claim-cache.json','relationship-cache.json','retrieval-cache.json','semantic-score-cache.json','story-projection-cache.json'].map(async name=>[name,(await bytes(join(store,name))).size])));
 const inc=await read(join(store,'relationship-audit.json')),cold=await read(join(control,'relationship-audit.json'));
 const published=await read(join(reader,'manifest.json')),controlPublication=await read(join(controlReader,'manifest.json'));
 report.heldOut=held.map(r=>({url:r.url,firstObservedAt:r.versions[0].firstObservedAt,contentDigest:digest(r.versions.at(-1).content)}));
 report.checks={
  C1_real200:held.length===count&&updated.metrics.urls-initial.length===count,
  C2_exact_ledger:JSON.stringify(updated.shards)===JSON.stringify(full.shards)&&updated.index===full.index,
  C3_lexical_reuse:ledger?.index?.computed===count&&ledger.index.reused===initial.length,
  C4_embedding_work:embeddings?.computed<=count&&embeddings.reused>=keys.size,
  C5_exact_relationships:JSON.stringify(inc.anchors)===JSON.stringify(cold.anchors),
  C6_exact_publication:JSON.stringify(published)===JSON.stringify(controlPublication),
  C7_pair_reuse:incremental?.graph?.relationshipCache?.reused>0,
  G1_rank_unchanged:published.rankDiagnostics?.prefixPreserved===true,
  G2_no_archive_expansion:updated.metrics.urls===records.length
 };
 report.metrics={initial:initial.length,updated:updated.metrics.urls,incremental,originalFullRecords:records.length,above3k:records.length>=3000,above10k:records.length>=10000};
}catch(error){report.error=String(error);process.exitCode=1;}
finally{await write(join(out,'incremental-replay.json'),report);await rm(temp,{recursive:true,force:true});}
console.log(JSON.stringify({...report,heldOut:report.heldOut?.length}));
if(Object.values(report.checks).some(value=>!value))process.exitCode=1;
