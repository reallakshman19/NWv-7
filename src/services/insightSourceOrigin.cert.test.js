import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {buildEventBriefings,filterBriefings} from './insightEventBriefing.js';
import {sourceOriginEvidence} from './insightSourceOrigin.js';
const oracle=JSON.parse(fs.readFileSync('benchmarks/insight/ins-r01-source-labels.json','utf8'));
const input=new Map();
for(const file of oracle.editions)for(const row of JSON.parse(fs.readFileSync(file,'utf8')).stories)input.set(row.id,row);
const project=rows=>buildEventBriefings({parents:[{parentId:'source-projection',canonicalHeadline:rows[0].title,clusterStoryIds:rows.map(r=>r.id),childStoryIds:rows.slice(1).map(r=>r.id),hiddenDuplicateIds:[]}],storiesById:new Map(rows.map(r=>[r.id,r]))})[0];
describe('Source assertions and relay attribution',()=>{
 it('retains the reported headline separately from contextual excerpt',()=>{
  for(const id of oracle.leadCases){const row=input.get(id);expect(row).toBeTruthy();const e=project([row]);expect(e.leadMatchesHeadline).toBe(true);expect(e.lead.title).toBe(row.title.trim());expect(e.lead.excerpt).toBe((row.summary||'').trim());expect(filterBriefings([e],e.headline,'','','rank')).toHaveLength(1);}
 });
 it('credits named relay agency without inventing publisher independence',()=>{
  for(const id of oracle.relayCases){const row=input.get(id);expect(row).toBeTruthy();expect(sourceOriginEvidence(row)).toMatchObject({agency:'reuters',relay:true});const e=project([row]);expect(e.originCount).toBe(1);expect(e.publisherCount).toBe(0);}
 });
 it('keeps the matching uncredited publisher distinct from the named agency',()=>{
  for(const [a,b] of oracle.relayPairs){expect(input.get(a)&&input.get(b)).toBeTruthy();const e=project([input.get(a),input.get(b)]);expect(e.originCount).toBe(1);expect(e.publisherCount).toBe(1);expect(e.reports.find(r=>r.id===b).attributedOrigin).toBeNull();}
 });
});
