import {selectPrefetchedSectionItems} from '../adapters/sectionsSnapshotFetcher.js';
import {filterEligibleSectionItems} from './rssAggregator.js';
import {expandNewsEvidenceRows} from './newsClusterEvidence.js';
import {prepareSectionRanking} from './topStories/sectionsRanking.js';
import {evaluateTopStoriesCore} from './topStories/topStoriesCore.js';
import {getTopStoriesPolicy} from './topStories/topStoriesPolicy.js';
import {getAgeBand} from './topStories/topStoriesEvidenceAdmission.js';
import {getAgeHours,getTimestampConfidence} from './topStories/topStoriesSignals.js';
import {buildInsightRankAuthority} from './insightRankAuthority.js';
import {compactRankObservation} from './insightRankHistory.js';
// A snapshot reference is a replay at the producer clock, never an assertion
// about an actual past device's Main ranking. Profile and policy remain explicit.
export function buildPublishedRankEvaluation(snapshot,settings,preferenceFingerprint){
 const now=Number(snapshot?.fetchedAt);
 if(!Number.isFinite(now)||now<=0||!snapshot.contentHash||!snapshot.sections||!preferenceFingerprint)return null;
 const policy=getTopStoriesPolicy();
 const sourceRows=Object.entries(snapshot.sections).flatMap(([section,rows])=>{
  const result=selectPrefetchedSectionItems(snapshot,section,Array.isArray(rows)?rows.length:0,now);
  return result.stale?[]:filterEligibleSectionItems(result.items,section,settings,settings.newsSources,now);
 });
 const timeEligibleItems=expandNewsEvidenceRows(sourceRows).filter(row=>!['expired','rejected'].includes(getAgeBand({ageHours:getAgeHours(row,now),timestampConfidence:getTimestampConfidence(row,now)},policy)));
 if(!timeEligibleItems.length)return null;
 const topFeedEvidence=timeEligibleItems.filter(row=>row.section==='topStories'||row.sourceSection==='topStories');
 const {input}=prepareSectionRanking({timeEligibleItems,topFeedEvidence,settings,nowMs:now});
 return {evaluation:evaluateTopStoriesCore(input,{limit:policy.limit}),sourceRows,now};
}
export function buildPublishedRankAuthority(snapshot,settings,preferenceFingerprint){
 const result=buildPublishedRankEvaluation(snapshot,settings,preferenceFingerprint);
 if(!result)return null;
 const {evaluation,sourceRows,now}=result;
 const authority=buildInsightRankAuthority(evaluation);
 return {...authority,preferenceFingerprint,sourceSnapshotAt:now,sourceSnapshotHash:snapshot.contentHash,provenance:'snapshot-reference',supportingReports:sourceRows};
}
export function buildPublishedRankObservation(snapshot,settings,preferenceFingerprint){
 return compactRankObservation(buildPublishedRankAuthority(snapshot,settings,preferenceFingerprint));
}
