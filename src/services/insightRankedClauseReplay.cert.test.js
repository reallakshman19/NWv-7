import {describe,it,expect} from 'vitest';
import archive from '../../audit/evidence/insight-angle-review-source-sample-20261211.json';
import {assertionSentences} from '../insight/src/cluster/sourceAssertion.js';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
import {rankedClauseAngles} from './insightRankedClauseAngles.js';
import {readerAngleEvidence} from './insightOverviewIntelligence.js';
import {classifyReportingKind} from './insightNewsFacets.js';
import {ownSourceText} from './insightStoryContext.js';
import {distinctRankedAngles} from './insightRankedSelection.js';
import {angleIsGeneric} from './insightEditorialAngles.js';
const rows=archive.records.map(row=>({...row,excerpt:row.summary,kind:classifyReportingKind(row)}));
const clauses=rows.flatMap(row=>[publisherHeadlineBody(row),...assertionSentences(row.excerpt)].filter(Boolean).map(text=>({row,text}))).slice(0,300);
describe('Frozen actual publication: 300-clause source-custody replay',()=>{
 it('reviews 300 clauses and reports specific vs generic coverage, not annotation accuracy',()=>{
  expect(clauses).toHaveLength(300);
  const counts={specific:0,generic:0,unscoped:0};let compound=0,rankedSpecific=0;
  for(const {row,text} of clauses){
   const angle=readerAngleEvidence(row,text),ranked=rankedClauseAngles(row,text);
   if(ranked.length)rankedSpecific++;if(ranked.length>1)compound++;
   for(const item of ranked)expect(ownSourceText(row,item.scope)).toBe(true);
   if(angle.scope)expect(ownSourceText(row,angle.scope)).toBe(true);
   if(!angle.scope)counts.unscoped++;
   else if(angleIsGeneric(angle.label))counts.generic++;
   else counts.specific++;
  }
  console.info('[Ranked Insight clause custody]',JSON.stringify({clauses:clauses.length,reports:new Set(clauses.map(x=>x.row.id)).size,...counts,rankedSpecific,compound}));
 });
 it('repetition of actual source rows cannot multiply angle counts',()=>{
  for(const row of rows){
   const one=distinctRankedAngles([row]);
   const repeat=distinctRankedAngles([row,row]);
   expect(repeat.map(x=>x.evidence.label)).toEqual(one.map(x=>x.evidence.label));
   for(const item of one)expect(ownSourceText(row,item.evidence.scope)).toBe(true);
  }
 });
});
