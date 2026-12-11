import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import {SNAPSHOT_SLOTS} from '../insight/src/types/index.ts';
import {createSnapshotRawFetcher} from '../adapters/insightSnapshotFetcher.js';
import {createSectionsAuthorityInsightRawFetcher} from '../adapters/insightSectionsAuthorityFallback.js';
import {combineRetainedRawFetchers,mergeRetainedHistory} from '../adapters/insightRetainedHistory.js';
import {getSnapshotStorySlot} from '../adapters/insightSnapshotIntake.js';
import {newsUrl} from './newsStoryIdentity.js';
import {isInsightReportCurrent} from './insightRetention.js';
import {resolveRelatedOccurrences,resolveInternalThreadWitnesses} from '../insight/src/pipeline/eventIntelligence.ts';
import {internalThreadWitnessIndex,relatedEventIndex} from './insightEventCatalog.js';
import {internalRankedWitnesses} from './insightRankedWitnesses.js';
import {rankedClauseAngles} from './insightRankedClauseAngles.js';
import {ownSourceText} from './insightStoryContext.js';
import {classifyReportingKind} from './insightNewsFacets.js';
const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
const sections=read('public/newsdata/sections_latest.json'),history=read('public/newsdata/insight_latest.json');
const sample=read('audit/evidence/insight-angle-review-source-sample-20261211.json');
const now=Math.max(Number(sections.fetchedAt),Number(history.fetchedAt));
const currentFetcher=createSectionsAuthorityInsightRawFetcher(sections),historyFetcher=createSnapshotRawFetcher(history);
const combined=combineRetainedRawFetchers(currentFetcher,historyFetcher);
const sourceRows=sample.records.map(row=>({...row,excerpt:row.summary,kind:classifyReportingKind(row)}));
describe('Real publication retention, exact witness and editorial falsifiers',()=>{
 it('F1 — current Sections fallback retains actual nonduplicated earlier Insight reports',async()=>{
  let uniqueOlder=0,total=0;
  for(const slot of SNAPSHOT_SLOTS){
   const current=await currentFetcher(slot,{referenceMs:now}),older=await historyFetcher(slot,{referenceMs:now}),rows=await combined(slot,{referenceMs:now});
   const currentUrls=new Set(current.map(newsUrl));
   uniqueOlder+=rows.filter(row=>!currentUrls.has(newsUrl(row))&&older.some(other=>newsUrl(row)===newsUrl(other))).length;
   total+=rows.length;
   expect(new Set(rows.map(newsUrl)).size).toBe(rows.length);
   for(const row of rows)expect([...current,...older].some(original=>newsUrl(original)===newsUrl(row)&&original.publishedAt===row.publishedAt&&original.title===row.title)).toBe(true);
  }
  expect(total).toBeGreaterThan(0);
  console.info('[Insight retained history]',JSON.stringify({currentClock:sections.fetchedAt,historyClock:history.fetchedAt,total,uniqueOlder}));
 });
 it('F2 — original publication dates determine slot and expiry',async()=>{
  for(const slot of SNAPSHOT_SLOTS)for(const row of await combined(slot,{referenceMs:now})){
   expect(isInsightReportCurrent(row,now)).toBe(true);
   expect(getSnapshotStorySlot(row,now)).toBe(slot);
  }
  const actual=history.stories.find(row=>isInsightReportCurrent(row,now));
  if(actual)expect(mergeRetainedHistory([], [actual],getSnapshotStorySlot(actual,now),now+7*86400000)).toEqual([]);
 });
 it('F3 — actual report endpoints within one parent preserve explicit thread evidence only',()=>{
  const [a,b,c]=sourceRows.map(row=>({...row,parentId:'parent',occurrenceAnchorId:row.id}));
  const eligible=new Map([a,b,c].map(row=>[row.id,row]));
  const edge={leftId:a.id,rightId:b.id,relation:'thread',reason:'explicit witnessed reference',evidence:['source reference']};
  const candidates=[edge,{leftId:b.id,rightId:c.id,relation:'related',reason:'topic only'}];
  expect(resolveRelatedOccurrences(candidates,eligible)).toEqual([]);
  const links=resolveInternalThreadWitnesses(candidates,eligible);
  expect(links).toHaveLength(1);
  const result={relatedOccurrences:[],internalThreadWitnesses:links};
  expect(relatedEventIndex(result).size).toBe(0);
  const witnesses=internalThreadWitnessIndex(result).get('parent');
  expect(witnesses).toHaveLength(1);
  const event={reports:[a,b,c],internalThreadWitnesses:witnesses};
  expect(internalRankedWitnesses(event,a).map(row=>row.id)).toEqual([b.id]);
  expect(internalRankedWitnesses(event,b).map(row=>row.id)).toEqual([a.id]);
 });
 it('F4 — a missing source endpoint and a generic relation cannot become thread evidence',()=>{
  const [a,b]=sourceRows.map(row=>({...row,parentId:'parent',occurrenceAnchorId:row.id}));
  const edge={leftId:a.id,rightId:b.id,relation:'thread',reason:'explicit reference',evidence:['source reference']};
  expect(resolveInternalThreadWitnesses([edge],new Map([[a.id,a]]))).toEqual([]);
  expect(resolveInternalThreadWitnesses([{...edge,relation:'related'}],new Map([[a.id,a],[b.id,b]]))).toEqual([]);
 });
 it('F5 — extracted clauses cannot borrow an unrelated source',()=>{
  for(let i=0;i<sourceRows.length;i++){
   const a=sourceRows[i],b=sourceRows[(i+1)%sourceRows.length];
   if(!ownSourceText(a,b.title))expect(rankedClauseAngles(a,b.title)).toEqual([]);
  }
 });
 it('G1 — original source wording survives the expanded semantic extraction',()=>{
  for(const row of sourceRows)for(const angle of rankedClauseAngles(row,row.title))expect(ownSourceText(row,angle.scope)).toBe(true);
 });
 it('G2 — stable URL deduplication and exact source clocks across repeated editions',async()=>{
  for(const slot of SNAPSHOT_SLOTS){
   const rows=await combined(slot,{referenceMs:now});
   expect(mergeRetainedHistory(rows,rows,slot,now).map(newsUrl)).toEqual(rows.map(newsUrl));
  }
 });
});
