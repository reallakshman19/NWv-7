import {projectInsightFreshness,mainRankSourceClocks} from '../../src/services/newsIntelligence/insightFreshness.mjs';
import {applyIncidentAuthority} from '../../src/services/insightIncidentAuthority.mjs';
import {orderAgeAdjustedIssues} from '../../src/services/insightAgeRanking.mjs';

// One producer admission boundary, existing verified incident authority, then
// editorial ordering. Never reorganize the Main rank list.
export function projectEditionIntegrity({candidates,rankLedger,registry,verifiedUpdates,decisionAt,rankPolicy,agePolicy}){
 const policy=rankPolicy.editionIntegrity;
 if(policy?.version!==1)throw Error('Explicit edition integrity policy required');
 const bounded=rankLedger.filter(e=>Number.isFinite(e.rankedAt)&&e.rankedAt<=decisionAt)
  .map(e=>({...e,rows:(e.rows??[]).filter(r=>Number.isInteger(r.rank)&&r.rank>=1&&r.rank<=rankPolicy.candidateLimit)}));
 const sourcePublishedAt=mainRankSourceClocks(bounded,decisionAt,rankPolicy.candidateLimit);
 const resolved=registry?applyIncidentAuthority(candidates,registry):{stories:candidates,verifiedBriefings:0,verifiedEpisodes:0,presentation:{}};
 const selection=projectInsightFreshness({ranked:resolved.stories,rankLedger:bounded,referenceMs:decisionAt,
   verifiedUpdates,limit:candidates.length,eligibilityPolicy:policy,sourcePublishedAt});
 // Presentation group IDs remain valid after exclusion; durable occurrence
 // IDs remain separate, and every surviving member shares one group key.
 const members=new Map();
 for(const row of selection.eligibleRows){
  const key=row.issueGroup||row.id;
  if(!members.has(key))members.set(key,[]);
  members.get(key).push(row.id);
 }
 const availableIds=new Set(selection.eligibleRows.map(r=>r.id));
 const eligible=selection.eligibleRows.map(row=>{
  // Excluded angles are context only, and only if the existing occurrence
  // authority independently supports this exact incident membership.
  const context=row.episodeStatus==='source-supported'&&row.episodeId
   ?resolved.stories.filter(r=>!availableIds.has(r.id)&&r.episodeId===row.episodeId&&
    r.issueGroup===row.issueGroup&&r.episodeStatus==='source-supported').map(r=>({
     id:r.id,title:r.title,detail:r.detail,anchorUrl:r.anchorUrl,dayCount:r.dayCount,reportCount:r.reportCount,angleLabels:r.angleLabels})):[];
  const used=new Set([row.id]);
  const alternateBriefings=[...(row.alternateBriefings??[]),...context].filter(x=>x.id&&!used.has(x.id)&&used.add(x.id));
  return {...row,issueGroup:members.get(row.issueGroup||row.id).slice().sort()[0],...(alternateBriefings.length?{alternateBriefings}:{})};
 });
 const ordered=eligible.sort((a,b)=>(b.editorialScore?.score??0)-(a.editorialScore?.score??0)||
  (a.ageRanking?.baseRank??0)-(b.ageRanking?.baseRank??0));
 const ranked=orderAgeAdjustedIssues(ordered,decisionAt,agePolicy);
 return {ranked,decisions:selection.decisions,clock:selection.clock,incident:{
  verifiedBriefings:resolved.verifiedBriefings,verifiedEpisodes:resolved.verifiedEpisodes,presentation:resolved.presentation},
  metrics:{available:candidates.length,eligible:ranked.length,excluded:candidates.length-ranked.length}};
}
