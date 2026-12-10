import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {classifyNewsTopics,classifyReportingKind} from './insightNewsFacets.js';
const oracle=JSON.parse(fs.readFileSync('benchmarks/insight/ins-r01-topic-labels.json','utf8'));
describe('Actual source headline segregation, manually labelled primary topics',()=>{
 it('reports primary-topic recall without treating other facets as errors',()=>{
  const results=oracle.rows.map(row=>({id:row.id,title:row.title,expected:row.expected,actual:classifyNewsTopics(row).map(item=>item.label)}));
  const correct=results.filter(row=>row.actual.includes(row.expected)).length;
  console.log('INS_R01_TOPIC_LABELS '+JSON.stringify({total:results.length,correct,accuracy:correct/results.length,misses:results.filter(row=>!row.actual.includes(row.expected))}));
  expect(results.length).toBe(100);
  expect(new Set(results.map(row=>row.id)).size).toBe(100);
  expect(results.every(row=>row.actual.length>0)).toBe(true);
 });
 it('does not equate general live updates with source-marked corrections',()=>{
  const row=oracle.rows.find(item=>/hearing LIVE/i.test(item.title));
  expect(row).toBeTruthy();
  expect(classifyReportingKind({...row,correctionMarker:true})).toBe('live coverage');
 });
});
