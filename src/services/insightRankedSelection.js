import {buildHistoricalSourceIndex} from './insightHistoricalSourceIndex.js';
import {projectHistoricalReport} from './insightRankedWitnesses.js';
import {newsUrl} from './newsStoryIdentity.js';
import {INSIGHT_RANK_POLICY,rankedInsightAnchors} from './insightRankAuthority.js';
import {rankedClauseAngles} from './insightRankedClauseAngles.js';
import {rankedContextPassages,rankedAngleFamily,nestedRankedScope} from './insightRankedSourceScope.js';
import {readerAngleEvidence,reportAngleEvidence} from './insightOverviewIntelligence.js';
import {editorialEvidenceFor,sourceAnglePassages} from './insightEditorialBrief.js';
import {supportsEditorialClaim,editorialClaimKey} from '../insight/src/cluster/sourceAssertion.js';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
import {angleIsGeneric} from './insightEditorialAngles.js';
import {latestCorrection} from './insightEventBriefing.js';
import {extractAttributedDevelopment,extractReportedChanges} from './insightClaimTransitions.js';
import {articleImageCandidates} from '../features/home/articlePresentation.js';
import {ownSourceText,reportedContextRole,reportedSequence} from './insightStoryContext.js';
import {visibleRankedReport as visible,anchoredContinuity,occurrenceRows,directRankedWitness,internalRankedWitnesses,historicalRankedWitnesses} from './insightRankedWitnesses.js';
import {compactRankObservation,storyRankHistory} from './insightRankHistory.js';
import {INSIGHT_HISTORY_HOURS} from './insightHistoryPolicy.js';
import {rankedSemanticPeers} from './insightSemanticStory.js';
import {INSIGHT_USES_SHARED_ANGLES,insightAngles} from './storyAngles/insight.js';
import {isInsightReportCurrent,isInsightHistoricalReport} from './insightRetention.js';

const norm=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const generic=new Set(['Other reporting','Related reporting','Reported action','Attributed statement','Unknown']);
const uniq=values=>[...new Set(values.filter(Boolean))];
const byUrl=rows=>new Set(rows.map(value=>newsUrl({url:value})).filter(Boolean));

function matchingAnchor(event,url){
 const reports=event.reports||[];
 const matched=reports.filter(row=>newsUrl(row)===url);
 const resolved=matched.flatMap(row=>visible(row)?[row]:
  row.survivorId&&row.suppressionReason!=='TIER_C_FALLBACK_SUPPRESSED'?reports.filter(other=>other.id===row.survivorId&&visible(other)):[]);
 const anchors=new Map(resolved.map(row=>[row.occurrenceAnchorId||'report:'+row.id,row]));
 return anchors.size===1?[...anchors.values()][0]:null;
}
// Use source-local editorial claims, never the count of publishers, generic
// reporting categories, timestamps or occurrence IDs as angle count.
export function distinctRankedAngles(rows,{shared=INSIGHT_USES_SHARED_ANGLES,lead=''}={}){
 if(shared)return insightAngles(rows.filter(visible),lead);
 const findings=[],byFamily=new Map(),byTyped=new Map(),byScope=new Map(),byRow=new Map(),byCorrection=new Map();
 const put=(map,key,value)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(value);};
 let ordinal=0;
 const typedKey=claims=>JSON.stringify([...new Set(claims.map(c=>{const key=JSON.parse(editorialClaimKey(c));key[2]=null;return JSON.stringify(key);}))].sort());
 for(const row of rows.filter(visible)){
  const headline=reportAngleEvidence(row,publisherHeadlineBody(row));
  const data=editorialEvidenceFor(row),passages=[...new Set([...sourceAnglePassages(row),...rankedContextPassages(row)])];
  const normalizedPassages=passages.map(text=>' '+norm(text)+' '),claimsByScope=new Map();
  for(const claim of [...data.titleClaims,...data.excerptClaims])if(claim.basis!=='role-action'){const key=norm(claim.scope);if(!claimsByScope.has(key))claimsByScope.set(key,[]);claimsByScope.get(key).push(claim);}
  const eligibleClaims=[...data.titleClaims,...data.excerptClaims.filter(claim=>normalizedPassages.some(text=>text.includes(' '+norm(claim.scope)+' ')))];
  const contextual=passages.flatMap(text=>{
   const angles=rankedClauseAngles(row,text);
   if(angles.length)return angles;
   const role=reportedContextRole(row,text);
   return role?[{label:role.label,scope:role.scope,basis:'reported-context',sourceContext:true,modality:role.qualified?'qualified':'reported'}]:[];
  });
  // Explicit publisher correction notices must survive generic-angle filters.
  // A changed article or a market 'correction' is not a correction notice.
  const corrections=[publisherHeadlineBody(row),...passages].filter(text=>/^(?:correction|corrected|retraction|withdrawal)\s*[:—–-]\s*\S/iu.test(text)).map(scope=>({scope,label:'Correction / retraction',basis:'explicit-source-correction',modality:'publisher notice'}));
  const headlineText=publisherHeadlineBody(row),sequence=reportedSequence(row,headlineText),context=reportedContextRole(row,headlineText);
  const headlineContext=sequence?{label:'Reported sequence',scope:sequence.scope,basis:'reported-context',modality:'reported',sourceContext:true}:context?{label:context.label,scope:context.scope,basis:'reported-context',modality:context.qualified?'qualified':'reported',sourceContext:true}:null;
  const candidates=[...corrections,...rankedClauseAngles(row,headlineText),headline,headlineContext,...eligibleClaims.map(claim=>readerAngleEvidence(row,claim.scope,claim)),...contextual];
  for(const evidence of candidates){
   if(!evidence?.scope||generic.has(evidence.label)||angleIsGeneric(evidence.label)||evidence.basis==='report-kind'||!ownSourceText(row,evidence.scope))continue;
   const scope=norm(evidence.scope);
   const claims=claimsByScope.get(scope)||[];
   const correction=evidence.basis==='explicit-source-correction';
   const matching=correction?(byCorrection.get(scope)||[]):claims.length?(byTyped.get(typedKey(claims))||[]):[...new Set([...(byScope.get(scope)||[]),...(byRow.get(row.id)||[])])].sort((a,b)=>a.order-b.order);
   const repeated=matching.find(prior=>{
    // A nested or identical sentence must not suppress a newly asserted
    // quantity, date, action, polarity or other typed proposition.
    const correction=evidence.basis==='explicit-source-correction',priorCorrection=prior.evidence.basis==='explicit-source-correction';
    if(correction||priorCorrection)return correction===priorCorrection&&prior.scope===scope;
    if(claims.length||prior.claims.length){
     return Boolean(claims.length&&prior.claims.length&&
       claims.every(c=>prior.claims.some(d=>supportsEditorialClaim(c,d)))&&
       prior.claims.every(c=>claims.some(d=>supportsEditorialClaim(c,d))));
    }
    return prior.scope===scope||(prior.row.id===row.id&&nestedRankedScope(prior.evidence.scope,evidence.scope));
   });
   if(repeated){
    if(newsUrl(repeated.row)!==newsUrl(row)&&!repeated.contribution.observations?.some(o=>newsUrl(o.row)===newsUrl(row)&&o.scope===scope)){
     (repeated.contribution.observations??=[]).push({row,evidence,scope,claims});
    }
    continue;
   }
   const family=rankedAngleFamily(evidence);
   const contribution={row,evidence,scope,claims};
   const entry={...contribution,contribution,order:ordinal++};
   if(correction)put(byCorrection,scope,entry);else if(claims.length)put(byTyped,typedKey(claims),entry);else {put(byScope,scope,entry);put(byRow,row.id,entry);}
   const representative=byFamily.get(family);
   if(representative){representative.contributions.push(contribution);continue;}
   const group={row,evidence,scope,claims,contributions:[contribution]};
   findings.push(group);byFamily.set(family,group);
  }
 }
 return findings;
}
function relatedOccurrences(event,anchor,byId){
 const peers=new Map();
 const thread=anchoredContinuity(event,anchor)?.thread;
 if(thread?.basis==='qualified scope'){
  for(const member of thread.occurrences||[]){
   const peer=byId.get(member.parentId);
   if(!peer||peer.id===event.id)continue;
   const witness=matchingAnchor(peer,newsUrl(member.source||{}));
   if(witness)peers.set(peer.id,{peer,witness});
  }
 }
 // A direct explicit report reference can connect distinct occurrences;
 // generic related links and transitive neighbor chains cannot qualify.
 for(const link of event.related||[]){
  if(link.relation!=='thread'||peers.has(link.id))continue;
  const peer=byId.get(link.id);
  if(!peer)continue;
  const local=occurrenceRows(event,anchor);
  const others=(peer.reports||[]).filter(visible);
  const witnesses=others.filter(other=>local.some(row=>directRankedWitness(row,other,link.witnesses||[])));
  const keys=new Set(witnesses.map(row=>row.occurrenceAnchorId||'report:'+row.id));
  if(keys.size===1)peers.set(peer.id,{peer,witness:witnesses[0]});
 }
 return [...peers.values()];
}
// Project the ranked anchor rather than an unrelated canonical headline from
// a broader engine parent. Only same-occurrence or witnessed thread reports
// contribute to the selected story. Reuse the existing transition extractors.
function projectRankedStory(event,anchor,rows,angles,rank,url,authority,index,historyHours){
 const reports=Array.from(new Map(rows.map(row=>[row.id,row])).values()).sort((a,b)=>b.publishedAt-a.publishedAt||String(a.id).localeCompare(String(b.id)));
 const known=new Set(reports.map(row=>row.id));
 const hidden=(event.reports||[]).filter(row=>row.hidden&&known.has(row.survivorId)&&row.suppressionReason!=='TIER_C_FALLBACK_SUPPRESSED');
 const topics=uniq(reports.flatMap(row=>(row.topicEvidence||[]).map(item=>item.label)));
 const kinds=uniq(reports.map(row=>row.kind));
 return {...event,featured:true,headline:anchor.title,lead:anchor,leadMatchesHeadline:true,leadHasMedia:articleImageCandidates(anchor).length>0,
  continuity:anchoredContinuity(event,anchor),internalThreadWitnesses:(event.internalThreadWitnesses||[]).filter(w=>known.has(w.localId)&&known.has(w.peerId)),reports:[...reports,...hidden],latest:reports[0],visibleCount:reports.length,
  memberIds:uniq([...reports,...hidden].map(row=>row.id)),memberUrls:uniq([url,...reports.map(row=>row.url),...hidden.map(row=>row.url)]),
  publisherCount:uniq(reports.map(row=>row.publisherFamily)).length,
  originCount:uniq(reports.map(row=>row.attributedOrigin)).length,relayCount:reports.filter(row=>row.relay).length,
  unknownOriginCount:reports.filter(row=>!row.attributedOrigin).length,
  topics:topics.length?topics:event.topics,categories:uniq(reports.map(row=>row.category||row.domain)),
  regions:uniq(reports.map(row=>row.region)),places:uniq(reports.flatMap(row=>row.places||[])),reportKinds:kinds,rank:rank-1,
  searchText:norm(reports.map(row=>[row.title,row.excerpt,row.category,row.region].join(' ')).join(' ')),
  matchesExcerpt:query=>reports.some(row=>norm(row.excerpt).includes(query)),
  correction:latestCorrection(reports.filter(row=>!row.rankedHistorical)),development:extractAttributedDevelopment(reports,{witnesses:[...(event.internalThreadWitnesses||[]),...(event.related||[]).filter(link=>link.relation==='thread').flatMap(link=>link.witnesses||[])]}),reportedChanges:extractReportedChanges(reports),
  hiddenCount:hidden.length,occurrenceGroupCount:new Set(reports.map(row=>row.occurrenceAnchorId||'report:'+row.id)).size,
  revisionCount:reports.reduce((n,row)=>n+(row.revisionHistory?.length||0),0),
  rankHistory:storyRankHistory(compactRankObservation(authority),[...(authority.rankHistory||[]),...(authority.publishedRankHistory||[])],[url,...reports.map(newsUrl),...hidden.map(newsUrl)],historyHours,{anchor}),
  indexedHistoricalCount:reports.filter(row=>row.indexedHistorical).length,
  topStoryRank:rank,insightRank:index,distinctAngleCount:angles.length,rankedAngleEvidence:angles,rankedAnchorUrl:url,rankedAt:authority.rankedAt};
}
export function selectRankedInsightStories(events,authority,now,{observe,historyHours=INSIGHT_HISTORY_HOURS,registry}={}){
 const anchors=rankedInsightAnchors(authority,now);
 const historicalIndex=buildHistoricalSourceIndex(registry,now,historyHours);
 const index=new Map(),byId=new Map(events.map(event=>[event.id,event]));
 for(const event of events)for(const url of byUrl(event.memberUrls||[])){
  if(!index.has(url))index.set(url,[]);
  index.get(url).push(event);
 }
 const selected=[],seenEvents=new Set(),seenThreads=new Set(),seenRanks=new Set();
 const candidates=anchors.flatMap(({rank,story})=>{const url=newsUrl(story);const matches=(index.get(url)||[]).flatMap(event=>{const anchor=matchingAnchor(event,url);return anchor?[{event,anchor}]:[];});return matches.length===1?[{rank,url,...matches[0]}]:[];});
 const byRank=new Map(candidates.map(c=>[c.rank,c]));
 for(const {rank,story} of anchors){
  if(selected.length>=INSIGHT_RANK_POLICY.storyLimit)break;
  if(seenRanks.has(rank))continue;
  seenRanks.add(rank);
  const url=newsUrl(story);
  const candidate=byRank.get(rank);
  if(!candidate){observe?.({rank,url,reason:'missing-or-ambiguous-anchor'});continue;}
  const {event,anchor}=candidate;
  const thread=anchoredContinuity(event,anchor)?.thread;
  const threadId=thread?.id;
  if(seenEvents.has(event.id)||(threadId&&seenThreads.has(threadId))){observe?.({rank,url,reason:'already-selected'});continue;}
  const related=relatedOccurrences(event,anchor,byId);
  const semantic=rankedSemanticPeers(anchor,candidates.filter(c=>c.event.id!==event.id),now,historyHours);
  for(const peer of semantic)if(!related.some(x=>x.peer.id===peer.event.id))related.push({peer:peer.event,witness:peer.anchor});
  const currentRows=[...occurrenceRows(event,anchor),...internalRankedWitnesses(event,anchor),...related.flatMap(({peer,witness})=>occurrenceRows(peer,witness))].filter(row=>isInsightReportCurrent(row,now,historyHours)&&isInsightHistoricalReport(row,now,historyHours));
  const indexed=historicalIndex.query(anchor,currentRows);
  const indexedRows=indexed.matches.map(item=>({...projectHistoricalReport(item.source,'source:'+(item.source.reportId||newsUrl(item.source)),item.observedAt),indexedHistorical:true}));
  const rows=[...new Map([...semantic.flatMap(c=>historicalRankedWitnesses(c.event,c.anchor,now,currentRows,historyHours)),...historicalRankedWitnesses(event,anchor,now,currentRows,historyHours),...indexedRows,...currentRows].map(row=>[newsUrl(row),row])).values()];
  const angles=distinctRankedAngles(rows,{lead:anchor.url});
  observe?.({rank,url,reason:angles.length<INSIGHT_RANK_POLICY.minimumDistinctAngles?'insufficient-angles':'selected',reportCount:rows.length,indexedCandidates:indexed.retrieved,indexedMatches:indexedRows.length,indexedEarlierCandidates:indexed.eligibleEarlier,indexedRawMatches:indexed.rawMatches,labels:angles.map(item=>item.evidence.label),distinctPublishers:uniq(rows.map(row=>row.publisherFamily)).length,threadWitnesses:(event.internalThreadWitnesses||[]).length,sourceReportIds:rows.map(row=>row.id),scopes:angles.map(item=>({reportId:item.row.id,label:item.evidence.label,scope:item.evidence.scope}))});
  if(angles.length<INSIGHT_RANK_POLICY.minimumDistinctAngles)continue;
  seenEvents.add(event.id);for(const {peer} of related)seenEvents.add(peer.id);
  if(threadId)seenThreads.add(threadId);
  selected.push(projectRankedStory(event,anchor,rows,angles,rank,url,authority,selected.length+1,historyHours));
 }
 return selected;
}
