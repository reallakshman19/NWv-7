import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import {getDefaultSettings} from '../utils/storage.js';
import {buildPublishedRankObservation} from './insightPublishedRankHistory.js';
import {mergePublishedRankHistory,rankHistoryBuckets,storyRankHistory} from './insightRankHistory.js';
import {runInsightPipeline,DEFAULT_CONFIG} from '../insight/src/index.ts';
import {createSnapshotRawFetcher} from '../adapters/insightSnapshotFetcher.js';
import {normalizeRawStories} from '../adapters/insightNormalizeRows.js';
import {reconcileStoryRegistry} from './insightStoryRegistry.js';
import {INSIGHT_HISTORY_HOURS} from './insightHistoryPolicy.js';
const root=process.env.INSIGHT_FIVE_DAY_INPUT_ROOT;
describe.skipIf(!root)('Five-day immutable source replay',()=>{
 it('preserves five dated publication inputs, reference rank provenance and historical story custody',async()=>{
  const read=(id,name)=>JSON.parse(fs.readFileSync(root+'/'+id+'/public/newsdata/'+name+'_latest.json','utf8'));
  let previous=null,archive=[],last=0;
  const metrics=[];
  const settings=getDefaultSettings(),fingerprint='benchmark-default-profile';
  for(const id of ['dec07','dec08','dec09','early','late']){
   const sections=read(id,'sections'),snapshot=read(id,'insight'),now=Number(sections.fetchedAt),start=performance.now();
   expect(now).toBeGreaterThan(last);last=now;
   const observation=buildPublishedRankObservation(sections,settings,fingerprint);
   expect(observation).not.toBeNull();expect(observation.rows.length).toBeGreaterThan(0);
   expect(observation.rows.length).toBeLessThanOrEqual(50);
   expect(observation.sourceSnapshotAt).toBe(now);expect(observation.provenance).toBe('snapshot-reference');
   archive=mergePublishedRankHistory(archive,observation,now);
   const raw=createSnapshotRawFetcher(snapshot);
   const result=await runInsightPipeline(async slot=>normalizeRawStories(await raw(slot,{referenceMs:now}),slot,DEFAULT_CONFIG,now),DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs:now});
   const registry=reconcileStoryRegistry(result,previous,now,{historyHours:INSIGHT_HISTORY_HOURS});previous={storyRegistry:registry};
   const buckets=rankHistoryBuckets(observation,archive);
   expect(buckets.length).toBe(5);
   expect(buckets.filter(b=>b.edition).every(b=>b.edition.rankedAt<=now)).toBe(true);
   const histories=observation.rows.map(row=>storyRankHistory(observation,archive,[row.url]));
   expect(histories.every(h=>h.days[0].state==='ranked')).toBe(true);
   metrics.push({edition:id,clock:now,ranked:observation.rows.length,availableBuckets:buckets.filter(b=>b.edition).length,overlapExactUrl:histories.filter(h=>h.daysRanked>1).length,registryRecords:registry.records.length,retained:registry.records.filter(r=>r.continuity==='retained').length,archivedSources:registry.records.reduce((n,r)=>n+(r.sourceObservations||[]).length,0),durationMs:Math.round(performance.now()-start)});
  }
  console.info('[Insight five-day replay]',JSON.stringify(metrics));
  expect(metrics.length).toBe(5);
 },120000);
});
