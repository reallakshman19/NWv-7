import {describe,it,expect} from 'vitest';
import archive from '../../audit/evidence/insight-angle-20261211.json';
import {sourceAnglePassages} from './insightEditorialBrief.js';
import {distinctRankedAngles} from './insightRankedSelection.js';
import {directRankedWitness,internalRankedWitnesses,historicalRankedWitnesses} from './insightRankedWitnesses.js';
import {ownSourceText} from './insightStoryContext.js';
import {classifyReportingKind} from './insightNewsFacets.js';
const rows=archive.cases.map(row=>({...row,excerpt:row.summary,kind:classifyReportingKind(row)}));
const now=Number(archive.fetchedAt);
describe('Ranked story source custody with frozen real publication records',()=>{
 it('F1 — no sibling occurrence without direct engine witness',()=>{
  const [lead,other]=rows;
  expect(internalRankedWitnesses({reports:[lead,other]},lead)).toEqual([]);
 });
 it('F2 — direct witness is directional or reciprocal, not topic equality',()=>{
  const [lead,other,third]=rows;
  expect(directRankedWitness(lead,other)).toBe(false);
  expect(directRankedWitness(lead,other,[{localId:lead.id,peerId:other.id}])).toBe(true);
  expect(directRankedWitness(lead,third,[{localId:lead.id,peerId:other.id}])).toBe(false);
 });
 it('F3 — source passage scope is original, not a compact display limit',()=>{
  let inspected=0;
  for(const row of rows)for(const text of sourceAnglePassages(row)){expect(ownSourceText(row,text)).toBe(true);inspected++;}
  expect(inspected).toBeGreaterThan(0);
 });
 it('F4 — generic related history is never a qualifying angle witness',()=>{
  const [lead,other]=rows;
  expect(historicalRankedWitnesses({lead,continuity:{id:'a',linked:[{source:other,observedAt:now}]}},lead,now,[lead])).toEqual([]);
 });
 it('F5 — future or expired prior observation cannot reappear',()=>{
  const [lead,other]=rows;
  const event={lead,continuity:{id:'a',observations:[{source:other,observedAt:now+1}]}};
  expect(historicalRankedWitnesses(event,lead,now,[lead])).toEqual([]);
 });
 it('G1 — retained actual observations preserve original text, URL and publication time',()=>{
  const [lead,other]=rows;
  const event={lead,continuity:{id:'a',observations:[{source:other,observedAt:now}]}};
  const history=historicalRankedWitnesses(event,lead,now,[lead]);
  expect(history).toHaveLength(1);
  expect(history[0]).toMatchObject({title:other.title,publishedAt:other.publishedAt,rankedHistorical:true});
  expect(ownSourceText(history[0],other.title)).toBe(true);
 });
 it('G2 — repeat evidence does not multiply angle labels',()=>{
  for(const row of rows){
   const original=distinctRankedAngles([row]);
   expect(distinctRankedAngles([row,row,row]).map(x=>x.evidence.label)).toEqual(original.map(x=>x.evidence.label));
   for(const item of original)expect(ownSourceText(row,item.evidence.scope)).toBe(true);
  }
 });
});
