import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import {getDefaultSettings} from '../utils/storage.js';
import {buildPublishedRankObservation,buildPublishedRankAuthority} from './insightPublishedRankHistory.js';
import {mergePublishedRankHistory,rankHistoryBuckets,storyRankHistory} from './insightRankHistory.js';
import {runInsightPipeline,DEFAULT_CONFIG} from '../insight/src/index.ts';
import {createSnapshotRawFetcher} from '../adapters/insightSnapshotFetcher.js';
import {normalizeRawStories} from '../adapters/insightNormalizeRows.js';
import {reconcileStoryRegistry} from './insightStoryRegistry.js';
import {rankedEvidenceForSlot} from '../adapters/insightRankedEvidence.js';
import {buildEventBriefings} from './insightEventBriefing.js';
import {rankedClauseAngles} from './insightRankedClauseAngles.js';
import {readerSourceSentences} from './insightReaderPassages.js';
import {ownSourceText} from './insightStoryContext.js';
import {classifyReportingKind} from './insightNewsFacets.js';
import {encodeInsightRegistry,decodeInsightRegistry} from './insightRegistryWire.js';
import {fitInsightRegistryPublication} from './insightRegistryPublication.js';
import {buildHistoricalSourceIndex} from './insightHistoricalSourceIndex.js';
import {selectRankedInsightStories} from './insightRankedSelection.js';
import {newsUrl} from './newsStoryIdentity.js';
import {INSIGHT_HISTORY_HOURS} from './insightHistoryPolicy.js';
const root=process.env.INSIGHT_FIVE_DAY_INPUT_ROOT;
describe.skipIf(!root)('Five-day immutable source replay',()=>{
 it('preserves five dated publication inputs, reference rank provenance and historical story custody',async()=>{
  const read=(id,name)=>JSON.parse(fs.readFileSync(root+'/'+id+'/public/newsdata/'+name+'_latest.json','utf8'));
  let previous=null,archive=[],last=0;
  const metrics=[];const seenClauses=new Set(),seenSources=new Set();let extracted=0;const sourceReview=[],candidateReview=[];let rawPrevious=null;
  const settings=getDefaultSettings(),fingerprint='benchmark-default-profile';
  for(const id of ['dec07','dec08','dec09','early','late']){
   const sections=read(id,'sections'),snapshot=read(id,'insight'),now=Number(sections.fetchedAt),start=performance.now();
   expect(now).toBeGreaterThan(last);last=now;
   const authority=buildPublishedRankAuthority(sections,settings,fingerprint);
   const observation=buildPublishedRankObservation(sections,settings,fingerprint);
   expect(observation).not.toBeNull();expect(observation.rows.length).toBeGreaterThan(0);
   expect(observation.rows.length).toBeLessThanOrEqual(50);
   expect(observation.sourceSnapshotAt).toBe(now);expect(observation.provenance).toBe('snapshot-reference');
   archive=mergePublishedRankHistory(archive,observation,now);
   const raw=createSnapshotRawFetcher(snapshot);
   const result=await runInsightPipeline(async slot=>{const rows=await raw(slot,{referenceMs:now});const urls=new Set(rows.map(newsUrl));return normalizeRawStories([...rows,...rankedEvidenceForSlot(authority,slot,now).filter(row=>!urls.has(newsUrl(row)))],slot,DEFAULT_CONFIG,now);},DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs:now});
   const registry=reconcileStoryRegistry(result,previous,now,{historyHours:INSIGHT_HISTORY_HOURS});
   const rawRegistry=metrics.length?reconcileStoryRegistry(result,rawPrevious,now,{historyHours:INSIGHT_HISTORY_HOURS}):registry;rawPrevious={storyRegistry:rawRegistry};
   const wire=encodeInsightRegistry(registry);
   // An ideal unbounded in-memory registry need not fit a transport decoder.
   // Every actual emitted payload must still decode losslessly below its limit.
   const fullDecoded=decodeInsightRegistry(JSON.parse(JSON.stringify(wire)));
   const fullBytes=new TextEncoder().encode(JSON.stringify(registry)).length;
   if(fullDecoded)expect(fullDecoded).toEqual(JSON.parse(JSON.stringify(registry)));
   else expect(fullBytes).toBeGreaterThan(16000000);
   const fitted=fitInsightRegistryPublication(snapshot,registry,archive);expect(fitted.bytes).toBeLessThanOrEqual(3000000);
   const publication=JSON.parse(fitted.output),decoded=decodeInsightRegistry(publication.storyRegistry);
   expect(decoded).not.toBeNull();expect(new TextEncoder().encode(JSON.stringify(decoded)).length).toBeLessThanOrEqual(16000000);
   const emittedDir=process.env.INSIGHT_BENCHMARK_OUTPUT_DIR||'artifacts/insight-ranked-browser';fs.mkdirSync(emittedDir,{recursive:true});fs.writeFileSync(emittedDir+'/r06-published-'+id+'.json',fitted.output);
   expect(publication.stories).toEqual(snapshot.stories);
   if(decoded){const ids=new Set(decoded.records.map(row=>row.id));expect(decoded.active.every(([,id])=>ids.has(id))).toBe(true);expect(decoded.records.every(row=>(row.linked||[]).every(id=>ids.has(id))&&(row.predecessors||[]).every(id=>ids.has(id)))).toBe(true);}
   previous=decoded?{storyRegistry:decoded}:null;
   const limit=60*(metrics.length+1);
   for(const original of snapshot.stories){if(seenClauses.size>=limit)break;
    const row={...original,excerpt:original.summary,kind:classifyReportingKind(original)};
    if(!newsUrl(row)||!row.publishedAt||row.publishedAt>now)continue;
    for(const clause of [row.title,...readerSourceSentences(row)]){if(seenClauses.size>=limit)break;const key=JSON.stringify([newsUrl(row),clause]);if(seenClauses.has(key)||!ownSourceText(row,clause))continue;seenClauses.add(key);seenSources.add(newsUrl(row));const angles=rankedClauseAngles(row,clause);const reviewId=sourceReview.length+1;sourceReview.push({reviewId,edition:id,url:newsUrl(row),publishedAt:row.publishedAt,title:row.title,clause});candidateReview.push({reviewId,angles});for(const angle of angles){expect(ownSourceText(row,angle.scope)).toBe(true);extracted++;}}
   }
   const buckets=rankHistoryBuckets(observation,archive);
   expect(buckets.length).toBe(5);
   expect(buckets.filter(b=>b.edition).every(b=>b.edition.rankedAt<=now)).toBe(true);
   const histories=observation.rows.map(row=>storyRankHistory(observation,archive,[row.url],INSIGHT_HISTORY_HOURS,{anchor:row.source}));
   result.storyRegistry=decoded;result.retentionReferenceMs=now;
   const fullIndex=buildHistoricalSourceIndex(registry,now,INSIGHT_HISTORY_HOURS),wireIndex=buildHistoricalSourceIndex(decoded,now,INSIGHT_HISTORY_HOURS);
   const retrievalAudit=authority.rows.map(({rank,story})=>{const full=fullIndex.query(story),wire=wireIndex.query(story);return {rank,url:newsUrl(story),title:story.title,fullCandidates:full.retrieved,wireCandidates:wire.retrieved,fullMatches:full.matches.length,wireMatches:wire.matches.length,matchedSources:wire.matches.map(x=>({url:newsUrl(x.source),title:x.source.title,observedAt:x.observedAt,publishedAt:x.source.publishedAt}))};});
   fs.writeFileSync(emittedDir+'/r07-retrieval-'+id+'.json',JSON.stringify(retrievalAudit,null,2));
   const decisions=[];
   const selected=selectRankedInsightStories(buildEventBriefings(result),{...authority,publishedRankHistory:archive},now,{registry:decoded,observe:d=>decisions.push(d)});
   expect(selected.every(s=>s.topStoryRank<=50&&s.distinctAngleCount>=2)).toBe(true);
   expect(new Set(selected.map(s=>s.id)).size).toBe(selected.length);
   expect(histories.every(h=>h.days[0].state==='ranked')).toBe(true);
   metrics.push({edition:id,clock:now,ranked:observation.rows.length,availableBuckets:buckets.filter(b=>b.edition).length,overlapExactUrl:histories.filter(h=>h.daysRanked>1&&!h.days.some(d=>d.semanticMatch)).length,sameBucketSemanticOverlap:histories.filter(h=>h.days[0]?.semanticMatch).length,historicalSemanticOverlap:histories.filter(h=>h.days.some(d=>d.historicalSemanticMatch)).length,selected:selected.length,selectedHistory: selected.map(s=>({rank:s.topStoryRank,daysRanked:s.rankHistory.daysRanked,available:s.rankHistory.availableDays,semanticDays:s.rankHistory.days.filter(d=>d.historicalSemanticMatch).length,historicalReports:s.reports.filter(r=>r.rankedHistorical).length,development:Boolean(s.development),reportedChanges:s.reportedChanges?.length||0})),registryRecords:registry.records.length,retained:registry.records.filter(r=>r.continuity==='retained').length,archivedSources:registry.records.reduce((n,r)=>n+(r.sourceObservations||[]).length,0),publicationBytes:fitted.bytes,decodedBytes:fitted.decodedBytes,idealDecodedBytes:fullBytes,wireRecords:fitted.recordCount,wireTrimmed:fitted.trimmed,activeRetained:fitted.activeRetained,activeTotal:fitted.activeTotal,rankedRetained:fitted.rankedRetained,rankedTotal:fitted.rankedTotal,indexedSourceTotal:fitted.indexedTotal,indexedSourceRetained:fitted.indexedRetained,anchorAuditCount:retrievalAudit.length,anchorsWithCandidates:retrievalAudit.filter(x=>x.wireCandidates>0).length,fullArchiveCandidates:retrievalAudit.reduce((n,x)=>n+x.fullCandidates,0),wireArchiveCandidates:retrievalAudit.reduce((n,x)=>n+x.wireCandidates,0),wireArchiveMatches:retrievalAudit.reduce((n,x)=>n+x.wireMatches,0),indexedCandidates:decisions.reduce((n,d)=>n+(d.indexedCandidates||0),0),indexedMatches:decisions.reduce((n,d)=>n+(d.indexedMatches||0),0),selectedIndexedReports:selected.reduce((n,s)=>n+s.indexedHistoricalCount,0),selectedHistoricalReports:selected.reduce((n,s)=>n+s.reports.filter(r=>r.rankedHistorical).length,0),idealRegistryRecords:rawRegistry.records.length,registryOmitted:!decoded,durationMs:Math.round(performance.now()-start)});
  }
  console.info('[Insight five-day replay]',JSON.stringify(metrics));
  const out=process.env.INSIGHT_BENCHMARK_OUTPUT_DIR||'artifacts/insight-ranked-browser';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/r04-cold-source-clauses.json',JSON.stringify(sourceReview,null,2));fs.writeFileSync(out+'/r04-candidate-clause-output.json',JSON.stringify(candidateReview,null,2));
  console.info('[Insight source-clause custody]',JSON.stringify({clauses:seenClauses.size,sourceReports:seenSources.size,extractedAngles:extracted,independentLabels:0}));
  expect(metrics.length).toBe(5);expect(seenClauses.size).toBe(300);expect(seenSources.size).toBeGreaterThanOrEqual(20);
 },120000);
});
