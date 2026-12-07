import {describe,it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {normalizeRawStories} from '../../../adapters/insightFetcher.js';
import {DEFAULT_CONFIG} from '../types';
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
