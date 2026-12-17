// Shared numeric priority policy. The clocks are source evidence, not refresh time.
export function validateAgePolicy(policy){
 if(!policy||policy.version!==1||!Number.isFinite(policy.dayHours)||policy.dayHours<=0||!Array.isArray(policy.rankPenalties)||!policy.rankPenalties.length||policy.rankPenalties[0]!==0||policy.rankPenalties.some((x,i)=>!Number.isFinite(x)||x<0||(i>0&&x<policy.rankPenalties[i-1]))||!Array.isArray(policy.resetDifferenceFields))throw Error('Explicit monotone Insight age policy required');
 return policy;
}
export function rankAgePenalty(age,referenceMs,policy){
 const p=validateAgePolicy(policy),clock=age?.lastMaterialAt??age?.firstSourceAt;
 const valid=Number.isFinite(clock)&&clock>0&&clock<=referenceMs;
 const day=valid?Math.floor((referenceMs-clock)/(p.dayHours*3600000))+1:null;
 return {day,penalty:p.rankPenalties[day===null?p.rankPenalties.length-1:Math.min(day-1,p.rankPenalties.length-1)],clock:valid?clock:null};
}
// Input already sorted by unadjusted editorial score. Alternatives share the
// same base issue position; they do not consume extra Top10 rank slots.
export function orderAgeAdjustedIssues(ranked,referenceMs,policy){
 if(!policy)return ranked; // Historical editions retain their original policy.
 const groups=new Map();
 for(const story of ranked){
  if(story.coverageRelationship==='unverified-previous-alternate')continue;
  const group=story.issueGroup||story.id;
  if(!groups.has(group))groups.set(group,groups.size+1);
 }
 return ranked.map((story,i)=>{
  const group=story.issueGroup||story.id;
  const baseRank=groups.get(group)??groups.size+1,age=rankAgePenalty(story.editorialAge,referenceMs,policy);
  return {story:{...story,ageRanking:{baseRank,...age,adjustedRank:baseRank+age.penalty}},i};
 }).sort((a,b)=>a.story.ageRanking.adjustedRank-b.story.ageRanking.adjustedRank||a.i-b.i).map(x=>x.story);
}
