import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {normalizeRawStories} from '../adapters/insightNormalizeRows.js';
import {buildFeatureReuse,featureReuseIndex} from '../adapters/insightFeatureReuse.js';
import {runInsightPipeline,DEFAULT_CONFIG} from '../insight/src/index.ts';
import {buildInsightSnapshotPool} from '../adapters/insightSnapshotFetcher.js';
import {getSnapshotStorySlot} from '../adapters/insightSnapshotIntake.js';
import {buildEventBriefings} from './insightEventBriefing.js';
import {hasDistinctDecisionStage} from '../insight/src/cluster/sourceAssertion.js';
const editions=['07','08','09','10'].map(day=>'public/newsdata/insight_2026-12-'+day+'.json');
const available=editions.every(file=>fs.existsSync(file));
const signature=result=>JSON.stringify([(result.rankedParents||result.parents).map(p=>[p.parentId,p.clusterStoryIds,p.childStoryIds]),[...result.storiesById].map(([id,row])=>[id,row.title,row.summary,row.embedding,row.entities,row.keywords,row.eventVerbs,row.numbers,row.occurrenceAnchorId,row.threadReference]),result.reportLineage?.map(x=>[x.id,x.survivorId,x.state]),result.relatedOccurrences,result.excludedReports?.map(x=>[x.id,x.parentId,x.reason])]);
async function replay(snapshot,prior){
 const referenceMs=Number(snapshot.fetchedAt),pool=buildInsightSnapshotPool(snapshot,referenceMs).pool,slots=new Map(),reuse=featureReuseIndex(buildFeatureReuse(prior));
 for(const row of pool){const slot=getSnapshotStorySlot(row,referenceMs);if(!slots.has(slot))slots.set(slot,[]);slots.get(slot).push(row);}
 const started=performance.now();
 const result=await runInsightPipeline(slot=>normalizeRawStories(slots.get(slot)||[],slot,DEFAULT_CONFIG,referenceMs,reuse),DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs});
 return {result,ms:performance.now()-started,reuseRows:reuse.size};
}
describe('actual consecutive publication refresh',()=>{
 it.runIf(available)('cold versus feature-reuse full output across three actual transitions',async()=>{
  let prior=null;const receipts=[];
  for(const file of editions){
   const snapshot=JSON.parse(fs.readFileSync(file,'utf8')),cold=await replay(snapshot);
   if(prior){const reused=await replay(snapshot,prior);const identical=signature(cold.result)===signature(reused.result);
    receipts.push({file,coldMs:cold.ms,reusedMs:reused.ms,priorFeatureRows:reused.reuseRows,identical});
   }
   for(const excluded of cold.result.excludedReports||[]){
    expect(cold.result.eligibleStoryIds.has(excluded.id)).toBe(false);
    const event=buildEventBriefings(cold.result).find(row=>row.id===excluded.parentId);
    expect(event?.reports.find(row=>row.id===excluded.id)?.hidden).toBe(true);
   }
   prior=cold.result;
  }
  const out=process.env.INSIGHT_BENCHMARK_OUTPUT_DIR||'artifacts/ins-r01';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/incremental-refresh.json',JSON.stringify(receipts,null,2));
  expect(receipts).toHaveLength(3);expect(receipts.every(row=>row.identical)).toBe(true);
 },180000);
 it('preserves distinct reported legal decision stages in the immutable original source pair',()=>{
  // Daily publication files legitimately rotate; preserve actual original source rows.
  const rows=new Map(JSON.parse(fs.readFileSync('benchmarks/insight/r7-frozen-source-cases.json','utf8')).records.map(row=>[row.id,row]));
  expect(rows.get('4b7491b936852938')).toBeTruthy();
  expect(rows.get('c61eae021602a19d')).toBeTruthy();
  expect(hasDistinctDecisionStage(rows.get('4b7491b936852938'),rows.get('c61eae021602a19d'))).toBe(true);
 });
});
