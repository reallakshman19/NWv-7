import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {sourceExcerpt,buildEditorialBrief,reportChronology,groupReportPerspectives,cleanSourceText} from './insightEditorialBrief.js';
import {getEmbeddings} from '../adapters/embeddingsAdapter.js';
import {cosineSimilarity} from '../insight/src/dedup/dedup.ts';
import {createSparseCosineComparator} from '../insight/src/dedup/sparseCosine.ts';
const edition=JSON.parse(fs.readFileSync('public/newsdata/insight_latest.json','utf8'));
const rows=edition.stories.filter(row=>row.id&&row.url&&row.title).slice(0,120).map(row=>({...row,excerpt:row.summary,publisher:row.source,hidden:false,kind:'report'}));
describe('actual editorial source fidelity and exact sparse math',()=>{
 it('every selected excerpt is an intact substring of its actual attributed feed text',()=>{
  let selected=0;
  for(const row of rows){const result=sourceExcerpt(row);expect(result.source.id).toBe(row.id);expect(result.source.url).toBe(row.url);for(const sentence of result.sentences){expect(cleanSourceText(row.excerpt)).toContain(sentence);selected++;}}
  expect(selected).toBeGreaterThan(0);
 });
 it('unknown occurrence anchors never promote related reports into lead evidence',()=>{
  const [lead,related]=rows;const brief=buildEditorialBrief({lead,reports:[lead,related]});
  expect(brief.supporting).toHaveLength(0);expect(brief.relatedCount).toBe(1);
  expect(reportChronology(rows).map(row=>row.id).sort()).toEqual(rows.map(row=>row.id).sort());
  expect(groupReportPerspectives(rows).flatMap(group=>group.rows).map(row=>row.id)).toEqual(rows.map(row=>row.id));
 });
 it('sparse cosine matches dense arithmetic on actual report embeddings in both directions',async()=>{
  const vectors=await getEmbeddings(rows.map(row=>row.title+' '+row.excerpt)),compare=createSparseCosineComparator(cosineSimilarity);
  for(const a of vectors)for(const b of vectors)expect(compare(a,b)).toBe(cosineSimilarity(a,b));
 });
});
