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
async function replay(snapshot,limit,trace=false){
 const ref=Number(snapshot.fetchedAt);
 const input={...snapshot,stories:snapshot.stories.slice(0,limit)};
 const pool=buildInsightSnapshotPool(input,ref).pool,slots=new Map();
 for(const story of pool){const key=getSnapshotStorySlot(story,ref);if(!slots.has(key))slots.set(key,[]);slots.get(key).push(story);}
 const t=performance.now();let selection=null,processingAt=null,profile=null,associationEvidence=null;
 const slotTimings=[];
 const ids=trace?new Set(input.stories.map(row=>row.id)):null;
 const associationTracePairs=ids?[...oracle.pairs,...(oracle.additionalPairs||[])].filter(pair=>ids.has(pair.a)&&ids.has(pair.b)).map(pair=>[pair.a,pair.b]):undefined;
 const result=await runInsightPipeline(async slot=>{
   const start=performance.now(),rows=await normalizeRawStories(slots.get(slot)||[],slot,DEFAULT_CONFIG,ref);
   slotTimings.push({slot,rows:rows.length,ms:performance.now()-start});return rows;
 },DEFAULT_CONFIG,undefined,undefined,event=>{if(event.phase==='processing-start')processingAt=performance.now();if(event.phase==='selection')selection=event;if(event.phase==='timing')profile=event;if(event.phase==='association-evidence')associationEvidence=event;},{referenceMs:ref,collectAssociationEvidence:true,associationTracePairs});
 const finished=performance.now();
 return {result,associationEvidence,summary:{raw:input.stories.length,pooled:pool.length,eligible:result.eligibleStoryIds?.size??result.storiesById.size,hidden:result.hiddenIds?.size??0,excluded:result.excludedEvidence?.size??0,clusters:selection?.clusterCount??null,ranked:selection?.ranked?.length??null,displayed:result.parents.length,elapsedMs:finished-t,normalizationAndIntakeMs:processingAt===null?null:processingAt-t,coreMs:processingAt===null?null:finished-processingAt,profile,slotTimings,parents:result.parents.map(p=>({id:p.parentId,headline:p.canonicalHeadline,memberIds:p.clusterStoryIds}))}};
}
function makeClassifier(result,evidence){
 const lineage=new Map((result.reportLineage||[]).map(row=>[row.id,row])),members=new Map((evidence?.members||[]).map(row=>[row.id,row])),aliases=new Map(evidence?.aliases||[]);
 const resolve=id=>{const seen=new Set();while(aliases.has(id)&&!seen.has(id)){seen.add(id);id=aliases.get(id);}return id;};
 const threadKeys=new Set([...(result.relatedOccurrences||[]),...(result.internalThreadWitnesses||[])].filter(link=>link.relation==='thread').map(link=>[link.leftId,link.rightId].sort().join('|')));
 const preThreadKeys=new Set((evidence?.threadLinks||[]).map(link=>[link.leftId,link.rightId].sort().join('|')));
 const traces=new Map((evidence?.pairTrace||[]).map(row=>[[row.leftId,row.rightId].sort().join('|'),row]));
 const relation=(a,b)=>!a?.parentId||!b?.parentId?'unobserved':a.parentId!==b.parentId?'unassociated':a.id===b.id?'same-report':a.occurrenceAnchorId&&b.occurrenceAnchorId?(a.occurrenceAnchorId===b.occurrenceAnchorId?'same-occurrence':'same-thread'):'legacy-unresolved';
 return (a,b)=>{
  const story=id=>result.storiesById.get(id)||(lineage.get(id)?.state==='resolved'?result.storiesById.get(lineage.get(id).survivorId):null);
  const x=story(a),y=story(b),typed=relation(x,y),pre=relation(members.get(resolve(a)),members.get(resolve(b)));
  const actual=!x?.parentId||!y?.parentId?'unobserved':x.parentId===y.parentId?'same':'distinct';
  const reason=actual==='unobserved'?[a,b].map(id=>result.excludedEvidence?.get(id)?.reason||(result.hiddenIds?.has(id)?'hard-duplicate':result.storiesById.has(id)?'missing-parent':'not-admitted')):null;
  const explicitThread=!!x&&!!y&&threadKeys.has([x.id,y.id].sort().join('|'));
  const preExplicitThread=preThreadKeys.has([resolve(a),resolve(b)].sort().join('|'));
  const resolvedIds=[resolve(a),resolve(b)];
  const trace={resolvedIds,preMembers:resolvedIds.map(id=>members.get(id)||null),exclusion:resolvedIds.map(id=>result.excludedEvidence?.get(id)?.reason||null),comparison:traces.get([...resolvedIds].sort().join('|'))||null};
  return {actual,reason,explicitThread,preExplicitThread,trace,actualTypedRelation:typed,referenceRelation:typed==='same-occurrence'||typed==='same-report'?'direct-occurrence':typed==='same-thread'?'thread-only':typed==='unassociated'?'separate-threads':typed,preEligibilityRelation:pre};
 };
}
export function typedMetrics(pairs,field='actualTypedRelation'){
 const confusion={};let directTP=0,directFP=0,directFN=0,directTN=0,unknown=0,unobserved=0,threadExpected=0,threadMatched=0,reportExpected=0,reportMatched=0;
 for(const pair of pairs){
  const expected=pair.expectedRelation,actual=pair[field]||'unobserved';
  if(!expected||expected==='uncertain'){unknown++;continue;}
  const key=expected+'|'+actual;confusion[key]=(confusion[key]||0)+1;
  if(actual==='unobserved'||actual==='legacy-unresolved'){unobserved++;continue;}
  const want=expected==='same-occurrence'||expected==='same-report',got=actual==='same-occurrence'||actual==='same-report';
  if(want&&got)directTP++;else if(want)directFN++;else if(got)directFP++;else directTN++;
  if(expected==='same-thread'){threadExpected++;if(actual==='same-thread')threadMatched++;}
  if(expected==='same-report'){reportExpected++;if(actual==='same-report')reportMatched++;}
 }
 return {confusion,directTP,directFP,directFN,directTN,unknown,unobserved,threadExpected,threadMatched,reportExpected,reportMatched,precision:directTP+directFP?directTP/(directTP+directFP):null,recall:directTP+directFN?directTP/(directTP+directFN):null};
}
describe('Source-labelled actual engine replay',()=>{
 it('reports actual membership and scale without a new quality gate',async()=>{
  const editions=[],pairs=[],additional=[],continuity=[];let previous=null;
  for(const {file,snapshot} of data){
   const {result,summary,associationEvidence}=await replay(snapshot,snapshot.stories.length,true);
   const classify=makeClassifier(result,associationEvidence);
   const current=new Map((result.rankedParents||result.parents).map(p=>[p.parentId,p.clusterStoryIds]));
   if(previous){const inverse=new Map();for(const [id,ids] of current)for(const member of ids){if(!inverse.has(member))inverse.set(member,new Set());inverse.get(member).add(id);}const transitions=[...previous].map(([id,ids])=>({id,successors:[...new Set(ids.flatMap(member=>[...(inverse.get(member)||[])]))]}));continuity.push({from:editions.at(-1)?.file,to:file,retained:transitions.filter(x=>x.successors.length===1).length,split:transitions.filter(x=>x.successors.length>1).length,absent:transitions.filter(x=>!x.successors.length).length,transitions});}previous=current;
   editions.push({file,...summary});
   const observed=new Set(snapshot.stories.map(r=>r.id));
   for(const pair of oracle.pairs)if(observed.has(pair.a)&&observed.has(pair.b))pairs.push({...pair,expectedReason:pair.reason,file,...classify(pair.a,pair.b)});
   for(const pair of oracle.additionalPairs||[])if(observed.has(pair.a)&&observed.has(pair.b))additional.push({...pair,expectedReason:pair.reason,file,...classify(pair.a,pair.b)});
  }
  const latest=data.at(-1).snapshot,scales=[];
  const repetitions=Number(process.env.INS_R01_SCALE_REPETITIONS||1);
  for(let repetition=0;repetition<repetitions;repetition++)for(const n of [100,500,latest.stories.length]){const {summary}=await replay(latest,n);scales.push({requested:n,repetition,...summary});}
  const unique=[...new Map(pairs.map(p=>[p.a+'|'+p.b,p])).values()],observed=unique.filter(p=>p.actual!=='unobserved');
  const tp=observed.filter(p=>p.expected==='same'&&p.actual==='same').length,fp=observed.filter(p=>p.expected==='distinct'&&p.actual==='same').length,fn=observed.filter(p=>p.expected==='same'&&p.actual==='distinct').length,tn=observed.filter(p=>p.expected==='distinct'&&p.actual==='distinct').length;
  const relationCounts=Object.fromEntries(['direct-occurrence','thread-only','separate-threads','legacy-unresolved'].map(relation=>[relation,observed.filter(p=>p.referenceRelation===relation).length]));
 const typedPairs=unique.filter(p=>p.expectedRelation),seenAdded=new Map(additional.map(p=>[p.a+'|'+p.b,p])),added=(oracle.additionalPairs||[]).map(p=>seenAdded.get(p.a+'|'+p.b)||{...p,actual:'unobserved',actualTypedRelation:'unobserved',reason:'not co-published in replay editions'});
 const threadGraphMetrics={expected:typedPairs.filter(p=>p.expectedRelation==='same-thread').length,matched:typedPairs.filter(p=>p.expectedRelation==='same-thread'&&(p.actualTypedRelation==='same-thread'||p.explicitThread)).length,falseDirect:typedPairs.filter(p=>p.expectedRelation==='distinct-occurrence'&&p.explicitThread).length,scope:'explicit report links; does not change legacy parent or direct metrics; distinct occurrence can be a related story'};
 const typedConfusion=typedMetrics(typedPairs),typedPreEligibility=typedMetrics(typedPairs,'preEligibilityRelation'),additionalTyped=typedMetrics(added);
 const pinned=JSON.parse(fs.readFileSync('benchmarks/insight/r18-immutable-source-excerpts.json','utf8')).records;
 const pinnedById=new Map(pinned.map(row=>[row.id,row]));
 const sourceDrift=[];
 for(const {file,snapshot} of data)for(const row of snapshot.stories){const original=pinnedById.get(row.id);if(original&&row.title!==original.title)sourceDrift.push({file,id:row.id,expectedTitle:original.title,actualTitle:row.title});}
 console.info('[Insight oracle source drift]',JSON.stringify({pinnedRecords:pinned.length,changedTitles:sourceDrift.length,ids:[...new Set(sourceDrift.map(x=>x.id))]}));
 const misses=typedPairs.filter(p=>['same-occurrence','same-report'].includes(p.expectedRelation)&&!['same-occurrence','same-report','unobserved','legacy-unresolved'].includes(p.actualTypedRelation));
 const missedThreads=typedPairs.filter(p=>p.expectedRelation==='same-thread'&&p.actualTypedRelation!=='same-thread'&&!p.explicitThread);
 const summarize=p=>({a:p.a,b:p.b,expected:p.expectedRelation,actual:p.actualTypedRelation,retrieved:p.trace?.comparison?.retrieved??null,reason:p.trace?.comparison?.comparison?.reason??'no evaluated pair receipt'});
 console.info('[Insight remaining direct misses]',JSON.stringify(misses.map(summarize)));
 console.info('[Insight remaining thread misses]',JSON.stringify(missedThreads.map(summarize)));
 console.info('[Insight labelled identity metrics]',JSON.stringify({labels:oracle.pairs.length,additionalLabels:added.length,developmentControls:oracle.developmentCases?.length||0,observed:observed.length,typedConfusion,threadGraphMetrics,additionalTyped}));
 const direct=typedPairs.filter(p=>p.expectedRelation==='same-occurrence'&&p.actualTypedRelation==='same-occurrence');
 const mutated=typedMetrics(typedPairs.map(p=>direct.includes(p)?{...p,actualTypedRelation:'same-thread'}:p));
 if(direct.length)expect(mutated.directTP).toBe(typedConfusion.directTP-direct.length);
 const splitMetrics=Object.fromEntries(['existing','development','reserve'].map(split=>{
   const subset=unique.filter(p=>(p.split||'existing')===split),seen=subset.filter(p=>p.actual!=='unobserved');
   return [split,{labels:subset.length,observed:seen.length,unobserved:subset.length-seen.length,tp:seen.filter(p=>p.expected==='same'&&p.actual==='same').length,fp:seen.filter(p=>p.expected==='distinct'&&p.actual==='same').length,fn:seen.filter(p=>p.expected==='same'&&p.actual==='distinct').length,tn:seen.filter(p=>p.expected==='distinct'&&p.actual==='distinct').length}];
  }));
  fs.mkdirSync(out,{recursive:true});
  // Review packet intentionally excludes expected labels, candidate relation,
  // retrieval diagnostics and scores. Freeze independent answers separately.
  const cold=typedPairs.filter(p=>p.trace?.leftSource&&p.trace?.rightSource).map((p,i)=>({reviewId:i+1,a:p.a,b:p.b,left:p.trace.leftSource,right:p.trace.rightSource})).map(({reviewId,a,b,left,right})=>({reviewId,a,b,left:{title:left.title,summary:left.summary},right:{title:right.title,summary:right.summary}}));
  fs.writeFileSync(path.join(out,'r06-cold-identity-pairs.json'),JSON.stringify(cold,null,2));
  console.info('[Insight cold identity packet]',JSON.stringify({pairs:cold.length,independentLabels:0}));
  fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'annotated-replay.json'),JSON.stringify({labelledPairs:oracle.pairs.length,metricScope:'parent-association',relationCounts,typedLabelCount:typedPairs.length,typedConfusion,typedPreEligibility,threadGraphMetrics,sourceDrift,additionalTyped,additionalPairs:added,continuity,scorerMutation:{mutatedDirect:direct.length,originalTP:typedConfusion.directTP,mutatedTP:mutated.directTP},splitMetrics,presentPairs:unique.length,observablePairs:observed.length,unobservedPairs:unique.length-observed.length,tp,fp,fn,tn,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null,editions,scales,pairs:unique,editionObservations:pairs},null,2));
  expect(editions.length).toBe(3);expect(unique.length).toBeGreaterThan(0);
 },420000);
});
