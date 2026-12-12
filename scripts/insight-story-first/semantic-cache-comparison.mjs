import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {createHybridRetriever} from './hybrid-retrieval.mjs';
import {semanticScoreCache} from './semantic-score-cache.mjs';
import {digest} from './incremental-cache.mjs';
export async function compareSemanticCache(root,anchors,policy,repetitions){
 const read=async name=>JSON.parse(await readFile(join(root,name),'utf8'));
 const manifest=await read('manifest.json'),semantic=await read('semantic-index.json'),lexical=await read(manifest.index),entities=await read('entity-index.json'),prior=await read('semantic-score-cache.json');
 const records=(await Promise.all(manifest.shards.map(read))).flat(),version=digest(['semantic-score-v1',semantic.model]);
 const urls=new Set(records.map(r=>r.url)),queries=anchors.filter(u=>urls.has(u));
 const times={on:[],off:[]};let exact=true,last=null;
 for(let i=0;i<repetitions;i++){
  const cache=semanticScoreCache(prior,version),on=createHybridRetriever(lexical,entities,semantic,records,policy,manifest.index,cache),off=createHybridRetriever(lexical,entities,semantic,records,policy,manifest.index);
  const run=fn=>{const at=performance.now(),output=queries.map(url=>fn(url));return {ms:performance.now()-at,output};};
  const a=i%2?run(on):run(off),b=i%2?run(off):run(on),enabled=i%2?a:b,disabled=i%2?b:a;
  times.on.push(enabled.ms);times.off.push(disabled.ms);exact&&=digest(enabled.output)===digest(disabled.output);last=cache.metrics;
 }
 const p95=values=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1];
 return {scope:'same genuine full corpus, equal fresh retriever construction outside timed region, retrieval-only warm score cache, alternating order',reports:records.length,queries:queries.length,repetitions,exact,scoreMetrics:last,p95:{on:p95(times.on),off:p95(times.off)},times};
}
