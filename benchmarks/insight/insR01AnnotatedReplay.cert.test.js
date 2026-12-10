import fs from 'node:fs';
import path from 'node:path';
import {describe,it,expect} from 'vitest';
import {DEFAULT_CONFIG,runInsightPipeline} from '../../src/insight/src/index.ts';
import {normalizeRawStories} from '../../src/adapters/insightNormalizeRows.js';
import {buildInsightSnapshotPool} from '../../src/adapters/insightSnapshotFetcher.js';
import {getSnapshotStorySlot} from '../../src/adapters/insightSnapshotIntake.js';
const oracle=JSON.parse(fs.readFileSync('benchmarks/insight/ins-r01-source-labels.json','utf8'));
const root=process.env.INS_R01_SOURCE_ROOT||process.cwd();
const out=process.env.INSIGHT_BENCHMARK_OUTPUT_DIR||'artifacts/ins-r01';
const data=oracle.editions.map(file=>({file,snapshot:JSON.parse(fs.readFileSync(path.resolve(root,file),'utf8'))}));
async function replay(snapshot,limit){
 const ref=Number(snapshot.fetchedAt);
 const input={...snapshot,stories:snapshot.stories.slice(0,limit)};
 const pool=buildInsightSnapshotPool(input,ref).pool,slots=new Map();
 for(const story of pool){const key=getSnapshotStorySlot(story,ref);if(!slots.has(key))slots.set(key,[]);slots.get(key).push(story);}
 const t=performance.now();let selection=null,processingAt=null,profile=null;
 const slotTimings=[];
 const result=await runInsightPipeline(async slot=>{
   const start=performance.now(),rows=await normalizeRawStories(slots.get(slot)||[],slot,DEFAULT_CONFIG,ref);
   slotTimings.push({slot,rows:rows.length,ms:performance.now()-start});return rows;
 },DEFAULT_CONFIG,undefined,undefined,event=>{if(event.phase==='processing-start')processingAt=performance.now();if(event.phase==='selection')selection=event;if(event.phase==='timing')profile=event;},{referenceMs:ref});
 const finished=performance.now();
 return {result,summary:{raw:input.stories.length,pooled:pool.length,eligible:result.eligibleStoryIds?.size??result.storiesById.size,hidden:result.hiddenIds?.size??0,excluded:result.excludedEvidence?.size??0,clusters:selection?.clusterCount??null,ranked:selection?.ranked?.length??null,displayed:result.parents.length,elapsedMs:finished-t,normalizationAndIntakeMs:processingAt===null?null:processingAt-t,coreMs:processingAt===null?null:finished-processingAt,profile,slotTimings,parents:result.parents.map(p=>({id:p.parentId,headline:p.canonicalHeadline,memberIds:p.clusterStoryIds}))}};
}
function classify(result,a,b){
 const parentFor=id=>result.storiesById.get(id)?.parentId||(result.reportLineage||[]).find(row=>row.id===id&&row.state==='resolved')?.parentId;
 const left=parentFor(a),right=parentFor(b);
 if(!left||!right)return {actual:'unobserved',reason:[a,b].map(id=>result.excludedEvidence?.get(id)?.reason||(result.hiddenIds?.has(id)?'hard-duplicate':result.storiesById.has(id)?'missing-parent':'not-admitted'))};
 const leftStory=result.storiesById.get(a)||result.storiesById.get((result.reportLineage||[]).find(row=>row.id===a)?.survivorId),rightStory=result.storiesById.get(b)||result.storiesById.get((result.reportLineage||[]).find(row=>row.id===b)?.survivorId);
 return {actual:left===right?'same':'distinct',reason:null,referenceRelation:left!==right?'separate-threads':leftStory?.occurrenceAnchorId&&rightStory?.occurrenceAnchorId?(leftStory.occurrenceAnchorId===rightStory.occurrenceAnchorId?'direct-occurrence':'thread-only'):'legacy-unresolved'};
}
describe('Source-labelled actual engine replay',()=>{
 it('reports actual membership and scale without a new quality gate',async()=>{
  const editions=[],pairs=[];
  for(const {file,snapshot} of data){
   const {result,summary}=await replay(snapshot,snapshot.stories.length);
   editions.push({file,...summary});
   const observed=new Set(snapshot.stories.map(r=>r.id));
   for(const pair of oracle.pairs)if(observed.has(pair.a)&&observed.has(pair.b))pairs.push({...pair,file,...classify(result,pair.a,pair.b)});
  }
  const latest=data.at(-1).snapshot,scales=[];
  const repetitions=Number(process.env.INS_R01_SCALE_REPETITIONS||1);
  for(let repetition=0;repetition<repetitions;repetition++)for(const n of [100,500,latest.stories.length]){const {summary}=await replay(latest,n);scales.push({requested:n,repetition,...summary});}
  const unique=[...new Map(pairs.map(p=>[p.a+'|'+p.b,p])).values()],observed=unique.filter(p=>p.actual!=='unobserved');
  const tp=observed.filter(p=>p.expected==='same'&&p.actual==='same').length,fp=observed.filter(p=>p.expected==='distinct'&&p.actual==='same').length,fn=observed.filter(p=>p.expected==='same'&&p.actual==='distinct').length,tn=observed.filter(p=>p.expected==='distinct'&&p.actual==='distinct').length;
  const relationCounts=Object.fromEntries(['direct-occurrence','thread-only','separate-threads','legacy-unresolved'].map(relation=>[relation,observed.filter(p=>p.referenceRelation===relation).length]));
 const typedPairs=observed.filter(p=>p.expectedRelation);
 const typedConfusion={};
 for(const pair of typedPairs){const key=pair.expectedRelation+'|'+pair.referenceRelation;typedConfusion[key]=(typedConfusion[key]||0)+1;}
 const splitMetrics=Object.fromEntries(['existing','development','reserve'].map(split=>{
   const subset=unique.filter(p=>(p.split||'existing')===split),seen=subset.filter(p=>p.actual!=='unobserved');
   return [split,{labels:subset.length,observed:seen.length,unobserved:subset.length-seen.length,tp:seen.filter(p=>p.expected==='same'&&p.actual==='same').length,fp:seen.filter(p=>p.expected==='distinct'&&p.actual==='same').length,fn:seen.filter(p=>p.expected==='same'&&p.actual==='distinct').length,tn:seen.filter(p=>p.expected==='distinct'&&p.actual==='distinct').length}];
  }));
  fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'annotated-replay.json'),JSON.stringify({labelledPairs:oracle.pairs.length,metricScope:'parent-association',relationCounts,typedLabelCount:typedPairs.length,typedConfusion,splitMetrics,presentPairs:unique.length,observablePairs:observed.length,unobservedPairs:unique.length-observed.length,tp,fp,fn,tn,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null,editions,scales,pairs:unique,editionObservations:pairs},null,2));
  expect(editions.length).toBe(3);expect(unique.length).toBeGreaterThan(0);
 },420000);
});
