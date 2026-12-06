import {recordOperation} from '../diagnosticsStore.js';
import {captureMode} from './runtime.js';
import {DETAIL_CHUNK,DETAIL_LIMITS} from './detailContract.js';
import {newId} from './contracts.js';
export function detailLimit(moduleId){return DETAIL_LIMITS[captureMode(moduleId)]||0;}
export function publishAuditRows(parent,moduleId,kind,total,rowAt,{stage='ranking',policyVersion=null,scopeId='default',limit=detailLimit(moduleId)}={}){
 try{
   if(!parent?.traceId||!Number.isSafeInteger(total)||total<1||limit<0)return 0;
   const count=Math.min(total,limit);
   for(let offset=0;offset<count;offset+=DETAIL_CHUNK){
     const rows=[];
     for(let i=offset;i<Math.min(count,offset+DETAIL_CHUNK);i++)rows.push(rowAt(i));
     recordOperation({moduleId,operation:'audit-detail',stage,scopeId,traceId:parent.traceId,runId:parent.runId,
       spanId:newId('audit'),parentSpanId:parent.spanId,policyVersion,outcome:'success',
       detail:{kind,offset,total,captured:count,rows},metrics:{outputCount:rows.length}});
   }
   if(count<total)recordOperation({moduleId,operation:'audit-detail-limit',stage,scopeId,traceId:parent.traceId,runId:parent.runId,spanId:newId('audit-gap'),parentSpanId:parent.spanId,
     outcome:'partial',reasonCodes:['OBS-08'],metrics:{expectedCount:total,outputCount:count,droppedCount:total-count}});
   return count;
 }catch{return 0;}
}
// Engine already produced the decision trace. Never calculate ranking again.
export function topStoryAuditRow(candidate,trace,index){
 const rank=candidate?._topStoryRank||{},score=rank.scoreBreakdown||{};
 return {ordinal:index+1,disposition:trace?.finalDisposition,reasons:[trace?.terminalReasonCode,...(trace?.contributingReasonCodes||[])],
   values:{rawScore:rank.score,normalizedScore:rank.normalizedScore,penalty:rank.penalties,threshold:rank.admissionThreshold,
     authoritativeRank:rank.authoritativeRank,selectedRank:trace?.selectedRank,displayedRank:trace?.displayedRank,sourceCount:rank.sourceCount},
   contributions:score.contributions,weights:score.weights};
}
export function insightParentAuditRow(parent,index,selectedRank){
 const debug=parent?.debug||{},base=debug.rankingFormulaDiagnostics||{},post=debug.postTreeQualityDiagnostics||{};
 const contributions=Object.fromEntries((base.contributionBreakdown||[]).map(x=>[x.key,x.weightedContribution]));
 for(const k of ['angleBonus','strongAngleBonus','childDepthBonus','sourceDiversityBonus','snapshotBonus','recoveryBonus','singleAnglePenalty','weakTreePenalty','thinChildPenalty'])if(Number.isFinite(post[k]))contributions[k]=k.endsWith('Penalty')?-post[k]:post[k];
 return {ordinal:index+1,disposition:selectedRank?'SELECTED':'NOT_SELECTED',reasons:parent.weakTree?['weak_tree']:[],
   values:{baseScore:parent.finalParentScore,postTreeScore:post.postTreeQualityScore,authoritativeRank:index+1,selectedRank,
     childCount:parent.childStoryIds?.length,angleCount:post.visibleAngleCount,sourceCount:post.childSourceGroupCount,weakTree:parent.weakTree?1:0},
   contributions,weights:base.weights};
}
