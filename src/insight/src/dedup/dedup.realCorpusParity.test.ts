import {describe,it,expect,vi} from 'vitest';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {normalizeRawStories} from '../../../adapters/insightFetcher.js';
import {DEFAULT_CONFIG,SNAPSHOT_SLOTS} from '../types';
import {runInsightPipeline} from '../pipeline/pipeline';
import {invalidateSlot} from '../cache/cacheManager';
import {removeHardDuplicates,createDuplicateDiagnostics} from './dedup';

describe('deduplication against pinned Main on the retained real corpus',()=>{
 it.runIf(Boolean(process.env.NW_BASELINE_ROOT))('preserves retained records, order, hidden identities and full decision evidence',async()=>{
  const baselinePath=path.resolve(process.env.NW_BASELINE_ROOT!,'src/insight/src/dedup/dedup.ts');
  const baseline=await import(/* @vite-ignore */ baselinePath);
  const snapshot=JSON.parse(await readFile('benchmarks/corpora/insight_2026-06-23/snapshot.json','utf8'));
  expect(snapshot.stories.length).toBe(678);
  const normalized=await normalizeRawStories(snapshot.stories,'now',DEFAULT_CONFIG,Number(snapshot.fetchedAt));
  expect(normalized.length).toBeGreaterThan(100);
  function run(engine:typeof removeHardDuplicates,diagnosticFactory:typeof createDuplicateDiagnostics,rows:typeof normalized){
   const input=structuredClone(rows),hidden=new Set<string>(),diagnostics=diagnosticFactory(),start=performance.now();
   const kept=engine(input,DEFAULT_CONFIG,hidden,diagnostics);
   return {result:{kept,hidden:[...hidden],diagnostics},ms:performance.now()-start};
  }
  const timings=[];
  // Exercise original order and reverse order; preserve the reference's
  // ordering-dependent decisions, not a newly invented expected ranking.
  for(const [index,rows] of [normalized,[...normalized].reverse()].entries()){
   const a=index===0?run(baseline.removeHardDuplicates,baseline.createDuplicateDiagnostics,rows):null;
   const b=run(removeHardDuplicates,createDuplicateDiagnostics,rows);
   const reference=a||run(baseline.removeHardDuplicates,baseline.createDuplicateDiagnostics,rows);
   expect(b.result).toEqual(reference.result);
   timings.push({input:rows.length,retained:b.result.kept.length,baselineMs:reference.ms,candidateMs:b.ms});
  }
  console.log('REAL_INSIGHT_DEDUP_PARITY '+JSON.stringify(timings));
 },120000);
});

it.runIf(Boolean(process.env.NW_BASELINE_ROOT))('compares intentional architecture changes to Main and proves indexed/exhaustive equivalence on the frozen real corpus',async()=>{
 const root=process.env.NW_BASELINE_ROOT!;
 const baseline=await import(/* @vite-ignore */ path.resolve(root,'src/insight/src/pipeline/pipeline.ts'));
 const baselineCache=await import(/* @vite-ignore */ path.resolve(root,'src/insight/src/cache/cacheManager.ts'));
 const snapshot=JSON.parse(await readFile('benchmarks/corpora/insight_2026-06-23/snapshot.json','utf8'));
 const now=Number(snapshot.fetchedAt),rows=await normalizeRawStories(snapshot.stories,'now',DEFAULT_CONFIG,now);
 expect(rows.length).toBeGreaterThan(100);
 const clock=vi.spyOn(Date,'now').mockReturnValue(now);
 try{
  for(const slot of SNAPSHOT_SLOTS){invalidateSlot(slot);baselineCache.invalidateSlot(slot);}
  const run=async(engine:typeof runInsightPipeline)=>{
   const input=structuredClone(rows),start=performance.now();
   const result=await engine(async slot=>slot==='now'?input:[],DEFAULT_CONFIG);
   return {result,ms:performance.now()-start};
  };
  const a=await run(baseline.runInsightPipeline),b=await run(runInsightPipeline);
  expect(a.result.parents.length).toBeGreaterThan(0);
  const reference=await runInsightPipeline(async slot=>slot==='now'?structuredClone(rows):[],DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs:now,exhaustiveClustering:true});
  const indexed=await runInsightPipeline(async slot=>slot==='now'?structuredClone(rows):[],DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs:now});
  const membership=(result:typeof indexed)=>result.rankedParents?.map(parent=>[parent.parentId,[...parent.clusterStoryIds].sort(),parent.childStoryIds,parent.hiddenDuplicateIds]);
  // The prior full equality test intentionally detects semantic changes; the
  // approved centroid/catalog/occurrence change is not a dedup optimization.
  // Preserve exact dedup parity above and compare same-policy retrieval here.
  expect(membership(indexed)).toEqual(membership(reference));
  expect(indexed.relatedOccurrences).toEqual(reference.relatedOccurrences);
  expect(indexed.reportLineage?.map(row=>[row.id,row.survivorId,row.parentId,row.state])).toEqual(reference.reportLineage?.map(row=>[row.id,row.survivorId,row.parentId,row.state]));
  expect(indexed.rankedParents?.length).toBeGreaterThan(0);
  const eligible=[...(indexed.eligibleStoryIds||[])].sort();
  expect(indexed.rankedParents?.flatMap(parent=>parent.clusterStoryIds).sort()).toEqual(eligible);
  console.log('REAL_INSIGHT_ARCHITECTURE_COMPARISON '+JSON.stringify({input:rows.length,baselineFeatured:a.result.parents.map(p=>p.canonicalHeadline),candidateFeatured:b.result.parents.map(p=>p.canonicalHeadline),baselineStories:a.result.storiesById.size,candidateStories:b.result.storiesById.size,baselineMs:a.ms,candidateMs:b.ms,indexedExhaustiveMembershipEqual:true}));
 }finally{
  clock.mockRestore();
  for(const slot of SNAPSHOT_SLOTS){invalidateSlot(slot);baselineCache.invalidateSlot(slot);}
 }
},120000);
