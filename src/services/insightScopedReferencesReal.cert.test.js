import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {readScopedReferences,compareScopedReferences,sourceHeadlineText} from '../insight/src/cluster/scopedReferences.js';
const oracle=JSON.parse(fs.readFileSync('benchmarks/insight/ins-r01-source-labels.json','utf8'));
const byId=new Map(oracle.editions.flatMap(file=>JSON.parse(fs.readFileSync(file,'utf8')).stories).map(row=>[row.id,row]));
const compare=(a,b)=>compareScopedReferences(readScopedReferences(byId.get(a)),readScopedReferences(byId.get(b)));
describe('actual source-scoped reference comparisons',()=>{
 it('recognizes named objects and executive compensation without sharing generic market subjects',()=>{
  expect(compare('cf12ad6b27330552','e3b827c20262e8f1').direct.length).toBeGreaterThan(0);
  expect(compare('c7132f7f2a9416b0','37ba0dd8b9d20f5c').direct.length).toBeGreaterThan(0);
  expect(compare('c7132f7f2a9416b0','9efe2c4593d40265').direct).toEqual([]);
 });
 it('keeps filing reports related without making the stock movement or filing the same occurrence',()=>{
  const pair=compare('5e7ba8c9aa31c2d5','9efe2c4593d40265');
  expect(pair.thread.length).toBeGreaterThan(0);expect(pair.direct).toEqual([]);
 });
 it('records typed evidence against the original source labels without an accuracy gate',()=>{
  const observations=[...oracle.pairs,...oracle.additionalPairs].filter(row=>byId.has(row.a)&&byId.has(row.b)).map(row=>({a:row.a,b:row.b,expectedRelation:row.expectedRelation,...compare(row.a,row.b)}));
  const out=process.env.INSIGHT_BENCHMARK_OUTPUT_DIR||'artifacts/ins-r01';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/scoped-references.json',JSON.stringify(observations,null,2));
  expect(observations.length).toBe(210);
 });
});


it('uses exact venue-qualified suspension and recognized relay navigation instead of company-only occurrence identity',()=>{
 const frozen=JSON.parse(fs.readFileSync('benchmarks/insight/r18-immutable-source-excerpts.json','utf8'));
 const records=new Map(frozen.records.map(row=>[row.id,row]));
 const pinned=(a,b)=>compareScopedReferences(readScopedReferences(records.get(a)),readScopedReferences(records.get(b)));
 const suspension=pinned('cbb482bdb9dbfac1','35c5dfc01c792bba');
 expect(suspension.direct.some(key=>key==='market-trading-suspension:spicejet|bse:suspension')).toBe(true);
 expect(pinned('eb2850ae933ec37b','35c5dfc01c792bba').direct).toEqual([]);
 expect(pinned('35c5dfc01c792bba','ad058e10815b4232').direct).toEqual([]);
 expect(pinned('664949715ebb8be9','6f84f7a36de64a7e').direct.some(key=>key.startsWith('exact-headline:'))).toBe(true);
});

// Source navigation is not a licence to erase a substantive final qualifier.
it('uses the same source-qualified headline normalization without deleting editorial scope',()=>{
 const rows=JSON.parse(fs.readFileSync('benchmarks/insight/r18-immutable-source-excerpts.json','utf8')).records;
 const byId=new Map(rows.map(row=>[row.id,row]));
 expect(sourceHeadlineText(byId.get('6f84f7a36de64a7e').title)).toBe(byId.get('664949715ebb8be9').title);
 const actual=JSON.parse(fs.readFileSync('benchmarks/insight/frozen-20261208-11/insight_2026-12-10.json','utf8')).stories;
 for(const row of actual){const normalized=sourceHeadlineText(row.title);expect(sourceHeadlineText(normalized)).toBe(normalized);}
 for(const id of ['89b0b856aded243f','ab3347cb823d8348','89f18d70b5030441']){
   const row=byId.get(id);expect(row).toBeDefined();expect(sourceHeadlineText(row.title)).toBe(row.title);
 }
});

// The actual retained June corpus exposed this regression in R21 Main parity.
it('recognizes the NDTV relay without erasing substantive suffixes',()=>{
 const actual=JSON.parse(fs.readFileSync('benchmarks/corpora/insight_2026-06-23/snapshot.json','utf8')).stories;
 const original=actual.find(row=>row.id==='2efcbac01f6ec7fa'),relay=actual.find(row=>row.id==='9c29632e2393a03f');
 expect(original).toBeDefined();expect(relay).toBeDefined();
 expect(sourceHeadlineText(relay.title)).toBe(original.title);
 expect(compareScopedReferences(readScopedReferences(original),readScopedReferences(relay)).direct).toContain('exact-headline:neet takes another political turn after students miss exam in bengaluru');
 for(const row of actual)expect(sourceHeadlineText(sourceHeadlineText(row.title))).toBe(sourceHeadlineText(row.title));
});
