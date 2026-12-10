import fs from 'node:fs';
import {beforeAll,describe,it,expect} from 'vitest';
import {normalizeRawStories} from '../adapters/insightNormalizeRows.js';
import {runInsightPipeline,DEFAULT_CONFIG} from '../insight/src/index.ts';
import {accumulateEventEmbedding,normalizeEventEmbedding} from '../insight/src/pipeline/eventIntelligence.ts';
import {buildEventBriefings,filterBriefings,insightEvidenceRevisionSignature} from './insightEventBriefing.js';
import {selectInsightLane} from './insightEventCatalog.js';

let result, events, normalized;
beforeAll(async()=>{
  const edition=JSON.parse(fs.readFileSync('public/newsdata/insight_latest.json','utf8'));
  const reference=Math.max(...edition.stories.map(row=>Number(row.publishedAt)||0));
  normalized=await normalizeRawStories(edition.stories,'now',DEFAULT_CONFIG,reference);
  result=await runInsightPipeline(async slot=>slot==='now'?normalized:[],DEFAULT_CONFIG,new Map(),undefined,undefined,{referenceMs:reference});
  events=buildEventBriefings(result);
},120000);
describe('INS-R01 complete event intelligence catalog, actual host edition',()=>{
  it('exposes all ranked parents once without altering the featured contract',()=>{
    expect(result.rankedParents.length).toBeGreaterThan(result.parents.length);
    expect(events.length).toBe(result.rankedParents.length);
    expect(new Set(events.map(row=>row.id)).size).toBe(events.length);
    expect(selectInsightLane(events,'briefing',false).map(row=>row.id)).toEqual(result.parents.map(row=>row.parentId));
  });
  it('retains duplicate provenance separately from eligible ranking records',()=>{
    expect(result.reportLineage.length).toBeGreaterThan(0);
    for(const edge of result.reportLineage){
      expect(result.eligibleStoryIds.has(edge.id)).toBe(false);
      if(edge.state==='resolved'){
        expect(result.storiesById.get(edge.survivorId)?.parentId).toBe(edge.parentId);
        const alias=events.find(row=>row.id===edge.parentId)?.reports.find(row=>row.id===edge.id);
        expect(alias?.hidden).toBe(true);
        expect(alias?.survivorId).toBe(edge.survivorId);
      }
    }
  });
  it('discovers a real nonfeatured event and keeps local filtering pure',()=>{
    const event=events.find(row=>!row.featured&&row.headline);
    expect(event).toBeTruthy();
    const signature=insightEvidenceRevisionSignature(result);
    const found=filterBriefings(selectInsightLane(events,'briefing',true),event.headline,'','','rank');
    expect(found.some(row=>row.id===event.id)).toBe(true);
    expect(insightEvidenceRevisionSignature(result)).toBe(signature);
  });
  it('only exposes attributed developments and preserves source categories/place metadata',()=>{
    for(const event of selectInsightLane(events,'developments',false)){
      expect(Boolean(event.development||event.correction||event.reportedChanges.length)).toBe(true);
      for(const change of event.reportedChanges){
        expect(event.reports.some(row=>row.id===change.source.id&&!row.hidden&&row.url===change.source.url)).toBe(true);
        expect(change.source.title).toContain(change.excerpt);
        expect(change.source.publishedAt).toBeGreaterThan(0);
      }
    }
    for(const event of events)for(const report of event.reports.filter(row=>!row.hidden)){
      if(report.category)expect(event.categories).toContain(report.category);
      for(const place of report.places)expect(event.places).toContain(place);
    }
  });
  it('accumulates actual article vectors without normalization bias',()=>{
    const vectors=normalized.map(row=>row.embedding).filter(row=>row.length>0).slice(0,12);
    expect(vectors.length).toBeGreaterThan(2);
    const sum=vectors.reduce(accumulateEventEmbedding,[]);
    const expected=vectors[0].map((_,i)=>vectors.reduce((total,row)=>total+row[i],0));
    expect(sum).toEqual(expected);
    const reversed=normalizeEventEmbedding([...vectors].reverse().reduce(accumulateEventEmbedding,[]));
    normalizeEventEmbedding(sum).forEach((value,i)=>expect(value).toBeCloseTo(reversed[i],10));
  });
});
