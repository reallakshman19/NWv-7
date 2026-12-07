import {it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {deduplicateAndCluster,compareStorySimilarity} from './similarity.js';
it.runIf(Boolean(process.env.NW_BASELINE_ROOT))('preserves Sections representative selection, evidence, scores and order on pinned Main snapshot',async()=>{
 const root=process.env.NW_BASELINE_ROOT;
 const baseline=await import(/* @vite-ignore */ path.resolve(root,'src/utils/similarity.js'));
 const snapshot=JSON.parse(await readFile(path.resolve(root,'public/newsdata/sections_latest.json'),'utf8'));
 const sections=Object.entries(snapshot.sections).filter(([,rows])=>Array.isArray(rows)&&rows.length>0);
 expect(sections.length).toBeGreaterThan(0);
 const timings=[];
 for(const [section,rows] of sections){
  const run=engine=>{const input=structuredClone(rows),start=performance.now();const result=engine(input);return {result,ms:performance.now()-start};};
  const a=run(baseline.deduplicateAndCluster),b=run(deduplicateAndCluster);
  expect(b.result).toEqual(a.result);
  for(let i=1;i<Math.min(rows.length,25);i++)expect(compareStorySimilarity(rows[i-1],rows[i],{newsIdentity:true})).toEqual(baseline.compareStorySimilarity(rows[i-1],rows[i],{newsIdentity:true}));
  timings.push({section,input:rows.length,retained:b.result.length,baselineMs:a.ms,candidateMs:b.ms});
 }
 console.log('REAL_SECTIONS_PARITY '+JSON.stringify(timings));
},120000);
