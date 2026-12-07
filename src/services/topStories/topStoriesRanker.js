import {beginOperation} from '../../data/diagnosticsStore.js';
import {detailLimit,publishAuditRows} from '../../data/observability/rankingAudit.js';
import {compactTopStoriesEvaluation} from '../../data/observability/topStoriesAuditProjection.js';
import {evaluateTopStoriesCore,TOP_STORIES_RANKER_VERSION} from './topStoriesCore.js';
export {TOP_STORIES_RANKER_VERSION,buildTopStoryCandidates,scoreTopStoryCandidate,selectTopStorySlots,explainTopStoryRank} from './topStoriesCore.js';

// One audit contract for both synchronous callers and worker-produced results.
export function publishTopStoriesEvaluation(finish,summary){
 finish({outcome:summary.invalid?'partial':'success',usable:true,reasonCodes:summary.invalid?['PROC-03']:[],metrics:summary.metrics});
 const limit=detailLimit('main');
 if(limit)try{
  publishAuditRows(finish,'main','top-candidate',summary.candidateCount,i=>summary.candidates[i],{policyVersion:TOP_STORIES_RANKER_VERSION,limit:Math.min(limit,summary.candidates.length)});
  publishAuditRows(finish,'main','top-build',summary.buildCount,i=>summary.build[i],{policyVersion:TOP_STORIES_RANKER_VERSION,limit:Math.min(limit,summary.build.length)});
 }catch{/* advisory only */}
}
export function evaluateTopStories(input={},options={}){
 const finish=beginOperation({moduleId:'main',operation:'top-stories-ranking',stage:'ranking',policyVersion:TOP_STORIES_RANKER_VERSION});
 try{
  const evaluation=evaluateTopStoriesCore(input,options);
  publishTopStoriesEvaluation(finish,compactTopStoriesEvaluation(evaluation,detailLimit('main')));
  return evaluation;
 }catch(error){finish({outcome:'failed',reasonCodes:['PROC-02']});throw error;}
}
export function rankTopStories(input={},options={}){return evaluateTopStories(input,options).selected;}
