import {getTopStoryDedupeKey} from '../../services/topStories/topStoriesCandidates.js';
export function topStoryAuditRow(candidate,trace,index){
 const rank=candidate?._topStoryRank||{},score=rank.scoreBreakdown||{};
 return {ordinal:index+1,disposition:trace?.finalDisposition,reasons:[trace?.terminalReasonCode,...(trace?.contributingReasonCodes||[])],
   values:{rawScore:rank.score,normalizedScore:rank.normalizedScore,penalty:rank.penalties,threshold:rank.admissionThreshold,
     authoritativeRank:rank.authoritativeRank,selectedRank:trace?.selectedRank,displayedRank:trace?.displayedRank,sourceCount:rank.sourceCount},
   contributions:score.contributions,weights:score.weights};
}

export function compactTopStoriesEvaluation(evaluation,limit=0){
 const {scoredCandidates,candidateBuildTrace,selectionTrace,displayed}=evaluation;
 const count=Math.max(0,Math.min(480,Number(limit)||0));
 const ordinals=count?new Map(scoredCandidates.map((row,i)=>[getTopStoryDedupeKey(row),i+1])):null;
 return {
  invalid:scoredCandidates.some(row=>!Number.isFinite(row._topStoryRank?.score)),
  metrics:{inputCount:evaluation.rawInputCount,normalizedCount:scoredCandidates.length,duplicateCount:Math.max(0,evaluation.rawInputCount-scoredCandidates.length),outputCount:displayed.length},
  candidateCount:scoredCandidates.length,buildCount:candidateBuildTrace.length,
  candidates:scoredCandidates.slice(0,count).map((row,i)=>topStoryAuditRow(row,selectionTrace[i],i)),
  build:candidateBuildTrace.slice(0,count).map((row,i)=>({ordinal:i+1,disposition:row.buildDisposition,reasons:[row.reasonCode],values:{sourceRowIndex:row.sourceRowIndex,representativeOrdinal:ordinals?.get(row.representativeKey)}})),
 };
}
