// Pure projection shared by the snapshot worker and the original engine.
import {DETAIL_LIMITS} from './detailContract.js';
export function insightParentAuditRow(parent,index,selectedRank){
 const debug=parent?.debug||{},base=debug.rankingFormulaDiagnostics||{},post=debug.postTreeQualityDiagnostics||{};
 const contributions=Object.fromEntries((base.contributionBreakdown||[]).map(x=>[x.key,x.weightedContribution]));
 for(const k of ['angleBonus','strongAngleBonus','childDepthBonus','sourceDiversityBonus','snapshotBonus','recoveryBonus','singleAnglePenalty','weakTreePenalty','thinChildPenalty'])if(Number.isFinite(post[k]))contributions[k]=k.endsWith('Penalty')?-post[k]:post[k];
 return {ordinal:index+1,disposition:selectedRank?'SELECTED':'NOT_SELECTED',reasons:parent.weakTree?['weak_tree']:[],
   values:{baseScore:parent.finalParentScore,postTreeScore:post.postTreeQualityScore,authoritativeRank:index+1,selectedRank,
     childCount:parent.childStoryIds?.length,angleCount:post.visibleAngleCount,sourceCount:post.childSourceGroupCount,weakTree:parent.weakTree?1:0},
   contributions,weights:base.weights};
}

export function compactInsightSelection(event,requestedLimit=0){
 const limit=Number.isFinite(requestedLimit)?Math.max(0,Math.min(DETAIL_LIMITS.full,Math.floor(requestedLimit))):0;
 const ranked=event.ranked||[],top=event.topParents||[],excluded=event.excludedEvidence;
 const parentRows=[],exclusionRows=[];
 if(limit){
   const chosen=new Map(top.map((p,i)=>[p.parentId,i+1]));
   for(let i=0;i<Math.min(ranked.length,limit);i++)parentRows.push(insightParentAuditRow(ranked[i],i,chosen.get(ranked[i].parentId)));
   if(excluded)for(const entry of excluded.values()){
     exclusionRows.push({ordinal:exclusionRows.length+1,disposition:'EXCLUDED',reasons:[entry?.reason]});
     if(exclusionRows.length>=limit)break;
   }
 }
 return {phase:'selection',compact:true,inputCount:event.inputCount,normalizedCount:event.eligibleCount,
   duplicateCount:Math.max(0,event.inputCount-event.dedupedCount),rejectedCount:excluded?.size||0,
   outputCount:top.length,rankedCount:ranked.length,invalid:ranked.some(p=>!Number.isFinite(p.finalParentScore)),
   parentRows,exclusionRows,captureLimit:limit};
}
