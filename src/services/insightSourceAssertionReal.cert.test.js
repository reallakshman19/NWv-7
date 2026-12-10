import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {readSourceAssertion,compareAssertionEvidence,assertionKeys,createAssertionActorIndex} from '../insight/src/cluster/sourceAssertion.js';
import {RetainedCandidateIndex} from '../insight/src/dedup/retainedCandidateIndex';
const file='public/newsdata/insight_2026-12-10.json';
const edition=JSON.parse(fs.readFileSync(fs.existsSync(file)?file:'public/newsdata/insight_latest.json','utf8'));
const byId=new Map(edition.stories.map(row=>[row.id,row]));
const contrasts=[["1c6052730417afe4","bf3cd5d0aef6e027","same"],["1c6052730417afe4","5c64ad3e35e7c851","same"],["1c6052730417afe4","812e07f229fef6ca","same"],["1c6052730417afe4","28363fc12fbc6d0a","same"],["bf3cd5d0aef6e027","5c64ad3e35e7c851","same"],["bf3cd5d0aef6e027","812e07f229fef6ca","same"],["bf3cd5d0aef6e027","28363fc12fbc6d0a","same"],["5c64ad3e35e7c851","812e07f229fef6ca","same"],["5c64ad3e35e7c851","28363fc12fbc6d0a","same"],["812e07f229fef6ca","28363fc12fbc6d0a","same"],["b13c84abb2432636","9c7c2c5611ecb588","same"],["b13c84abb2432636","1ab549e67cefce85","unknown"]];
describe('source assertion and exact candidate pruning',()=>{
 it.runIf(contrasts.every(([a,b])=>byId.has(a)&&byId.has(b)))('checks 12 actual source contrasts and retrieval keys',()=>{
  const index=createAssertionActorIndex(edition.stories.map(readSourceAssertion));
  for(const [a,b,expected] of contrasts){
   const x=readSourceAssertion(byId.get(a)),y=readSourceAssertion(byId.get(b));
   expect(compareAssertionEvidence(x,y,index).relation,`${a} / ${b}`).toBe(expected);
   if([a,b].includes('28363fc12fbc6d0a'))expect(compareAssertionEvidence(x,y).relation).toBe('related');
   if(expected==='same')expect(assertionKeys(x).some(key=>assertionKeys(y).includes(key))).toBe(true);
  }
 });
 it('preserves original family order, cardinality bound and promotion over actual records',()=>{
  const idx=new RetainedCandidateIndex();
  const size=title=>{const norm=title.toLowerCase().replace(/\s+/g,' ').trim();return new Set(Array.from({length:Math.max(0,norm.length-2)},(_,i)=>norm.slice(i,i+3))).size;};
  const keys=edition.stories.map(row=>({size:size(row.title),family:row.sourceGroup||row.source}));
  keys.forEach((k,i)=>idx.set(i,k.size,k.family));
  for(const k of keys.slice(0,100)){
   expect(idx.familyPositions(k.family)).toEqual(keys.flatMap((v,i)=>v.family===k.family?[i]:[]));
   expect(idx.titlePositions(k.size,.96)).toEqual(keys.flatMap((v,i)=>{const max=Math.max(k.size,v.size);return max>0&&Math.min(k.size,v.size)/max<.96?[]:[i];}));
  }
  const replacement=keys.at(-1);idx.set(0,replacement.size,replacement.family);keys[0]=replacement;
  expect(idx.familyPositions(replacement.family)).toEqual(keys.flatMap((v,i)=>v.family===replacement.family?[i]:[]));
 });
});
