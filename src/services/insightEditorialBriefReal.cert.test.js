import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {sourceExcerpt,buildEditorialBrief,reportChronology,groupReportPerspectives,cleanSourceText,editorialEvidenceFor,storyThreadBrief,storyAngleHistory,compareStoryAngleHistory,createEditorialViewProjection} from './insightEditorialBrief.js';
import {supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
import {getEmbeddings} from '../adapters/embeddingsAdapter.js';
import {cosineSimilarity} from '../insight/src/dedup/dedup.ts';
import {createSparseCosineComparator} from '../insight/src/dedup/sparseCosine.ts';
const edition=JSON.parse(fs.readFileSync('public/newsdata/insight_latest.json','utf8'));
const rows=edition.stories.filter(row=>row.id&&row.url&&row.title).slice(0,120).map(row=>({...row,excerpt:row.summary,publisher:row.source,hidden:false,kind:'report'}));
describe('actual editorial source fidelity and exact sparse math',()=>{
 it('every selected excerpt is an intact substring of its actual attributed feed text',()=>{
  let selected=0;
  for(const row of rows){const result=sourceExcerpt(row);expect(result.source.id).toBe(row.id);expect(result.source.url).toBe(row.url);for(const sentence of [...result.sentences,...result.context]){expect(cleanSourceText(row.excerpt)).toContain(sentence);selected++;}}
  expect(selected).toBeGreaterThan(0);
 });
 it('unknown occurrence anchors never promote related reports into lead evidence',()=>{
  const [lead,related]=rows;const brief=buildEditorialBrief({lead,reports:[lead,related]});
  expect(brief.supporting).toHaveLength(0);expect(brief.relatedCount).toBe(1);
  expect(reportChronology(rows).map(row=>row.id).sort()).toEqual(rows.map(row=>row.id).sort());
  expect([...new Set(groupReportPerspectives(rows).flatMap(group=>group.rows).map(row=>row.id))].sort()).toEqual(rows.map(row=>row.id).sort());
 });
 it('sparse cosine matches dense arithmetic on actual report embeddings in both directions',async()=>{
  const vectors=await getEmbeddings(rows.map(row=>row.title+' '+row.excerpt)),compare=createSparseCosineComparator(cosineSimilarity);
  for(const a of vectors)for(const b of vectors)expect(compare(a,b)).toBe(cosineSimilarity(a,b));
 });
});

describe('R2 actual source claims and attributed context',()=>{
 const actual=edition.stories.filter(row=>row.id&&row.url&&row.title);
 it('preserves exact source spans and separates matching assertions from context',()=>{
  let typed=0,direct=0,context=0,unknown=0;
  for(const row of actual){
   const evidence=editorialEvidenceFor(row),report={...row,excerpt:row.summary,editorialEvidence:evidence};
   expect(editorialEvidenceFor(report)).toBe(evidence);
   const all=[...evidence.titleClaims,...evidence.excerptClaims];
   if(all.length)typed++;else unknown++;
   for(const claim of all)expect(cleanSourceText(claim.field==='title'?row.title:row.summary)).toContain(claim.scope);
   const out=sourceExcerpt(report);
   for(const sentence of out.sentences){expect(evidence.excerptClaims.some(c=>c.scope===sentence&&evidence.titleClaims.some(a=>supportsEditorialClaim(a,c)))).toBe(true);direct++;}
   for(const sentence of out.context){expect(cleanSourceText(row.summary)).toContain(sentence);expect(out.sentences).not.toContain(sentence);context++;}
  }
  console.log('INS_R2_CLAIM_SCOPE '+JSON.stringify({rows:actual.length,typed,unknown,direct,context}));
  expect(typed).toBeGreaterThan(0);expect(unknown).toBeGreaterThan(0);
 });
 it('distinguishes actual share-price movements, compensation, and mismatched excerpts',()=>{
  const archiveRows=['08','09','10','11'].flatMap(day=>JSON.parse(fs.readFileSync('benchmarks/insight/frozen-20261208-11/insight_2026-12-'+day+'.json','utf8')).stories);
  const witnesses=new Map(archiveRows.map(row=>[row.id,row]));
  let observed=0;
  for(const id of ['1f88949aece0deca','cd0389d9ed63252b','a606d0efadabbf5f','cb95d8aeed11b472','efcbbc1356676ffc']){
   const row=witnesses.get(id);expect(row,'missing archived source '+id).toBeTruthy();observed++;
   expect(editorialEvidenceFor(row).titleClaims.some(c=>c.predicate==='market-price')).toBe(true);
  }
  for(const id of ['c7132f7f2a9416b0','fc08c942db4162ee','3e3d1c160e7f9836']){
   const row=witnesses.get(id);expect(row,'missing archived source '+id).toBeTruthy();observed++;
   const claims=editorialEvidenceFor(row).titleClaims;
   expect(claims.some(c=>c.predicate==='market-price')).toBe(false);
   expect(claims.some(c=>c.predicate==='compensation')).toBe(true);
  }
  for(const id of ['3e3d1c160e7f9836','fc08c942db4162ee','efcbbc1356676ffc','88d71f2f635f10d3']){
   const row=witnesses.get(id);expect(row,'missing archived source '+id).toBeTruthy();observed++;
   expect(sourceExcerpt({...row,excerpt:row.summary}).sentences).toHaveLength(0);
  }
  expect(observed).toBe(12);
 });
});

// Actual archived reports with controlled graph metadata; projection control,
// not an independent association benchmark.
it('summarizes a directly linked occurrence once without transitive expansion',()=>{
 const frozen=JSON.parse(fs.readFileSync('benchmarks/insight/r18-immutable-source-excerpts.json','utf8'));
 const records=new Map(frozen.records.map(row=>[row.id,row]));
 const report=(id,anchor)=>{const row=records.get(id);return {...row,excerpt:row.summary,publisher:row.source,hidden:false,kind:'report',occurrenceAnchorId:anchor};};
 const lead=report('481b47179ce9a6eb','481b47179ce9a6eb');
 const anchor='1386b60f7b7a0972';
 const related=[report(anchor,anchor),report('813c103a104905f4',anchor),report('b33ace1e54d287a7',anchor)];
 related[0].threadReference={relation:'thread',anchorReportId:lead.id};
 const unlinked=report('a6b00f15de8ca05e','a6b00f15de8ca05e');
 const result=storyThreadBrief({lead,reports:[lead,...related,unlinked]});
 expect(result).toHaveLength(1);
 expect(result[0].reports.map(row=>row.id).sort()).toEqual(related.map(row=>row.id).sort());
 expect(result[0].source.id).toBe(anchor);
 for(const {contribution} of result[0].contributions){
  expect(related.some(row=>row.id===contribution.row.id)).toBe(true);
  expect(cleanSourceText(contribution.claim.field==='title'?contribution.row.title:contribution.row.excerpt)).toContain(contribution.text);
 }
 unlinked.threadReference={relation:'thread',anchorReportId:related[0].id};
 expect(storyThreadBrief({lead,reports:[lead,...related,unlinked]}).flatMap(item=>item.reports.map(row=>row.id)).sort()).toEqual(related.map(row=>row.id).sort());
});

it('exposes directly linked real-source sibling contributions as related-only history',()=>{
 const records=JSON.parse(fs.readFileSync('benchmarks/insight/r18-immutable-source-excerpts.json','utf8')).records;
 const byId=new Map(records.map(row=>[row.id,row]));
 const report=(id,anchor)=>{const row=byId.get(id);return {...row,excerpt:row.summary,publisher:row.source,hidden:false,kind:'report',occurrenceAnchorId:anchor};};
 const lead=report('481b47179ce9a6eb','481b47179ce9a6eb');
 const sibling=report('1386b60f7b7a0972','1386b60f7b7a0972');
 const same=report('813c103a104905f4',sibling.id);
 const unrelated=report('a6b00f15de8ca05e','a6b00f15de8ca05e');
 sibling.threadReference={relation:'thread',anchorReportId:lead.id};
 unrelated.threadReference={relation:'thread',anchorReportId:sibling.id};
 const event={id:lead.id,lead,reports:[lead,sibling,same,unrelated]};
 const history=storyAngleHistory(event,null,new Map([[event.id,event]]),createEditorialViewProjection(event));
 const related=history.flatMap(group=>group.items).filter(item=>item.relatedOnly);
 expect(related.length).toBeGreaterThan(0);
 expect(related.every(item=>[sibling.id,same.id].includes(item.row.id)&&item.occurrenceId===sibling.id)).toBe(true);
 expect(compareStoryAngleHistory(history.map(group=>({...group,items:group.items.filter(item=>item.relatedOnly)})))).toEqual([]);
});
