// Independent rank arithmetic for verification only. Do not import the production age sorter.
// Group identities have already been established by the source-backed grouping engine.
export function expectedAgeOrder(base,referenceMs,policy){
 if(!policy)return base;
 const positions=new Map();
 const rows=base.map((story,index)=>{
  const group=story.issueGroup||story.id;
  if(!positions.has(group))positions.set(group,positions.size+1);
  const clock=story.editorialAge?.lastMaterialAt??story.editorialAge?.firstSourceAt;
  const valid=Number.isFinite(clock)&&clock>0&&clock<=referenceMs;
  const day=valid?1+Math.trunc((referenceMs-clock)/(policy.dayHours*3600000)):null;
  const penalty=policy.rankPenalties[day===null?policy.rankPenalties.length-1:Math.min(day-1,policy.rankPenalties.length-1)];
  const baseRank=positions.get(group),adjustedRank=baseRank+penalty;
  return {story:{...story,ageRanking:{baseRank,day,penalty,clock:valid?clock:null,adjustedRank}},index};
 });
 return rows.sort((a,b)=>a.story.ageRanking.adjustedRank-b.story.ageRanking.adjustedRank||a.index-b.index).map(r=>r.story);
}
