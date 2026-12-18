// Evidence replay only. Dated source observations do not constitute older
// article bytes or a new material event. No public publisher uses this file.
import {projectExactIncidentAttachments} from '../../src/services/newsIntelligence/exactIncidentAttachment.mjs';
import {projectInsightFreshness} from '../../src/services/newsIntelligence/insightFreshness.mjs';
import {selectDistinctIssues} from '../../src/services/insightIssuePresentation.mjs';

const fields=['facilityId','unitId','occurrenceDate','incidentType'];
const hash=/^[a-f0-9]{64}$/u;
const anchorUrls=row=>[...new Set([row.anchorUrl,...(row.rankAnchors??[]).map(a=>a.url)].filter(Boolean))];
const context=row=>({...Object.fromEntries(['id','title','detail','anchorUrl','dayCount','reportCount','imageUrl','imageMedia']
 .filter(k=>row[k]!==undefined).map(k=>[k,row[k]])),coverageRole:'incident-history'});
const sameScope=(a,b)=>fields.every(k=>a[k]===b[k]);
const cardIds=rows=>rows.map(r=>r.id);
function omanDocumentId(url){
 try{
  const u=new URL(url);
  if(u.origin!=='https://timesofoman.com'||u.username||u.password||u.search)return null;
  return u.pathname.match(/^\/{1,2}article\/(\d+)-[a-z0-9-]+\/?$/u)?.[1]??null;
 }catch{return null;}
}
const targetPaths=(rows,ids)=>rows.flatMap((r,i)=>[r,...(r.alternateBriefings??[])].filter(a=>ids.has(a.id))
 .map(a=>({slot:i+1,role:a.id===r.id?'lead':'alternate',id:a.id,leadId:r.id,detail:a.detail,anchorUrl:a.anchorUrl})));
export function replayProspectiveTimesLeads({pinned,captures,authority,rankLedger,now=Date.now()}){
 const limit=pinned.manifest.stories.length,cutoff=pinned.manifest.referenceMs;
 const copies=new Map(),pool=pinned.pool.stories,archiveLeadUrls=new Set(pinned.manifest.stories.map(r=>r.anchorUrl));
 const archiveIds=new Set(pool.flatMap(r=>[r.id,r.issueGroup,r.eventId].filter(Boolean)));
 const claims=[];let referenceMs=cutoff;
 for(const {result,archivedUrl} of captures){
  if(copies.has(archivedUrl))throw Error('Duplicate capture for a historical lead URL');
  copies.set(archivedUrl,result);
  const observedAt=Date.parse(result?.observedAt);
  if(!archiveLeadUrls.has(archivedUrl)||result?.status!=='prospective-scope-corroborated'||
   !omanDocumentId(archivedUrl)||omanDocumentId(archivedUrl)!==result.articleId||
   result.historicalRevisionVerified!==false||result.canAffectRanking!==false||
   result.independentAuthorityVotes!==0||!hash.test(result.pageSha256??'')||!(observedAt>cutoff&&observedAt<=now))continue;
  const candidates=result.candidates??[];
  if(!candidates.length||!candidates.every(c=>sameScope(c,candidates[0])))continue;
  const scope=candidates[0];
  const matching=authority.filter(a=>a.verifiedAt>cutoff&&a.verifiedAt<=observedAt&&sameScope(scope,a)&&
   a.evidence?.length>=2&&a.evidence.every(e=>e.observedAt>cutoff&&hash.test(e.sourceVersion??'')));
  if(matching.length!==1||archiveIds.has(matching[0].incidentId))continue;
  const [a]=matching;
  claims.push({...Object.fromEntries(fields.map(k=>[k,scope[k]])),occurrenceKey:a.occurrenceKey,reportId:archivedUrl,
   sourceVersion:result.pageSha256,observedAt,asOfStatus:'verified',role:'response'});
  referenceMs=Math.max(referenceMs,observedAt);
 }
 const approved=authority.filter(a=>a.verifiedAt>cutoff);
 const verified=projectExactIncidentAttachments({authority:approved,claims,referenceMs});
 const incidentByUrl=new Map(verified.attachments.map(a=>[a.reportId,a.incidentId]));
 const matchedByIncident=new Map(),leadIds=new Set(pinned.manifest.stories.map(r=>r.id));
 for(const row of pool){
  if(!leadIds.has(row.id))continue;
  const anchors=anchorUrls(row),incident=incidentByUrl.get(anchors[0]);
  if(!incident||!anchors.every(u=>incidentByUrl.get(u)===incident))continue;
  if(!matchedByIncident.has(incident))matchedByIncident.set(incident,[]);
  matchedByIncident.get(incident).push(row);
 }
 const coEligible=new Map([...matchedByIncident].filter(([,r])=>r.length>=2));
 const target=new Set([...coEligible.values()].flat().map(r=>r.id));
 const scoped=pool.map(row=>{
  if(!target.has(row.id))return row;
  const incident=incidentByUrl.get(row.anchorUrl);
  return {...row,issueGroup:incident,eventId:incident,episodeId:incident};
 });
 // Restore only the positively scoped partner. No historic row gains
 // freshness. Previously linked alternates on other cards stay intact.
 const decorate=list=>list.map(row=>{
  if(!target.has(row.id))return row;
  const others=coEligible.get(row.episodeId).filter(r=>r.id!==row.id);
  const originals=row.alternateBriefings??[],byId=new Map(originals.map(r=>[r.id,r]));
  for(const r of others)byId.set(r.id,context(r));
  return {...row,alternateBriefings:[...byId.values()]};
 });
 // First reproduce the selective pool re-key as a falsifier: it can
 // accidentally promote an unverified sibling from the now-vacated group.
 const frozen=selectDistinctIssues(pool,limit),structural=decorate(selectDistinctIssues(scoped,limit));
 const freshness=(list,n=limit)=>projectInsightFreshness({ranked:list,rankLedger,referenceMs,limit:n,verifiedUpdates:[]});
 const freshControl=freshness(pool),freshScoped=freshness(scoped);
 const freshCards=decorate(freshScoped.stories);
 // Instead select from the already deduplicated/eligible ordered list.
 // Fold verified leads at the display boundary, not in the candidate pool.
 // A truly verified historical partner remains reachable but cannot rank.
 const foldDisplay=selected=>{
  const seen=new Set(),folded=[];
  for(const row of selected){
   if(!target.has(row.id)){folded.push(row);continue;}
   const event=incidentByUrl.get(row.anchorUrl);
   if(seen.has(event))continue;
   seen.add(event);folded.push({...row,episodeId:event});
  }
  return decorate(folded.slice(0,limit));
 };
 const controlledStructural=foldDisplay(selectDistinctIssues(pool,pool.length));
 const controlledFresh=foldDisplay(freshness(pool,pool.length).stories);
 const sideEffects=(before,after)=>{
  const old=new Set(cardIds(before)),current=new Set(cardIds(after));
  return {newlyPromoted:[...current].filter(id=>!old.has(id)),removed:[...old].filter(id=>!current.has(id))};
 };
 const summaries=(rows)=>({topLevel:cardIds(rows),paths:targetPaths(rows,target)});
 return {referenceMs,archiveCutoff:cutoff,verifiedLeadIds:[...matchedByIncident.values()].flat().map(r=>r.id),targetLeadIds:[...target],
  attachments:verified.attachments,attachmentDecisions:verified.decisions,
  mode:'private-prospective-ranked-diagnostic',published:false,approvedFreshnessRenewals:0,
  baseline:summaries(frozen),structuralOnly:summaries(structural),sameClockFreshnessOnly:summaries(freshControl.stories),
  sameClockFreshnessAndGrouping:summaries(freshCards),
  displayBoundaryStructural:summaries(controlledStructural),
  displayBoundarySameClock:summaries(controlledFresh),
  poolRekeySideEffectsAtSameClock:sideEffects(freshControl.stories,freshCards),
  displayBoundarySideEffectsAtSameClock:sideEffects(freshControl.stories,controlledFresh),
  targetClocks:freshControl.decisions.filter(x=>incidentByUrl.has(x.anchorUrl)),sourcePoolPreserved:pool.length,
  unaffectedPoolRows:scoped.filter((r,i)=>r===pool[i]).length};
}
