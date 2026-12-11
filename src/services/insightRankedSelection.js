import {newsUrl} from './newsStoryIdentity.js';
import {INSIGHT_RANK_POLICY,rankedInsightAnchors} from './insightRankAuthority.js';
import {readerAngleEvidence,reportAngleEvidence} from './insightOverviewIntelligence.js';
import {editorialEvidenceFor,sourceExcerpt} from './insightEditorialBrief.js';
import {supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
import {angleIsGeneric} from './insightEditorialAngles.js';
import {ownSourceText} from './insightStoryContext.js';

const norm=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const generic=new Set(['Other reporting','Related reporting','Reported action','Attributed statement','Unknown']);
const visible=row=>Boolean(row?.id&&row.url&&row.title&&!row.hidden&&row.publishedAt>0);
const byUrl=rows=>new Set(rows.map(value=>newsUrl({url:value})).filter(Boolean));

function matchingAnchor(event,url){
 const reports=event.reports||[];
 const matched=reports.filter(row=>newsUrl(row)===url);
 const resolved=matched.flatMap(row=>visible(row)?[row]:
  row.survivorId&&row.suppressionReason!=='TIER_C_FALLBACK_SUPPRESSED'?reports.filter(other=>other.id===row.survivorId&&visible(other)):[]);
 const anchors=new Map(resolved.map(row=>[row.occurrenceAnchorId||'report:'+row.id,row]));
 return anchors.size===1?[...anchors.values()][0]:null;
}
function occurrenceRows(event,anchor){
 return (event.reports||[]).filter(row=>visible(row)&&(anchor.occurrenceAnchorId?row.occurrenceAnchorId===anchor.occurrenceAnchorId:row.id===anchor.id));
}
// Use source-local editorial claims, never the count of publishers, generic
// reporting categories, timestamps or occurrence IDs as angle count.
export function distinctRankedAngles(rows){
 const findings=[];
 for(const row of rows.filter(visible)){
  const headline=reportAngleEvidence(row,publisherHeadlineBody(row));
  const excerpt=sourceExcerpt(row);
  const candidates=[headline,...[...excerpt.sentences,...excerpt.context].map(text=>readerAngleEvidence(row,text))];
  const data=editorialEvidenceFor(row);
  for(const evidence of candidates){
   if(!evidence?.scope||generic.has(evidence.label)||angleIsGeneric(evidence.label)||evidence.basis==='report-kind'||!ownSourceText(row,evidence.scope))continue;
   const scope=norm(evidence.scope);
   const claims=[...data.titleClaims,...data.excerptClaims].filter(c=>c.basis!=='role-action'&&norm(c.scope)===scope);
   if(findings.some(prior=>prior.evidence.label===evidence.label||prior.scope===scope||
      (claims.length&&prior.claims.length&&claims.every(c=>prior.claims.some(d=>supportsEditorialClaim(c,d)))&&prior.claims.every(c=>claims.some(d=>supportsEditorialClaim(c,d))))))continue;
   findings.push({row,evidence,scope,claims});
  }
 }
 return findings;
}
function relatedOccurrences(event,anchor,byId){
 const peers=new Map();
 const thread=event.continuity?.thread;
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
  const witnesses=others.filter(other=>local.some(row=>
   row.threadReference?.relation==='thread'&&row.threadReference.anchorReportId===other.id||
   other.threadReference?.relation==='thread'&&other.threadReference.anchorReportId===row.id));
  const keys=new Set(witnesses.map(row=>row.occurrenceAnchorId||'report:'+row.id));
  if(keys.size===1)peers.set(peer.id,{peer,witness:witnesses[0]});
 }
 return [...peers.values()];
}
export function selectRankedInsightStories(events,authority,now){
 const anchors=rankedInsightAnchors(authority,now);
 const index=new Map(),byId=new Map(events.map(event=>[event.id,event]));
 for(const event of events)for(const url of byUrl(event.memberUrls||[])){
  if(!index.has(url))index.set(url,[]);
  index.get(url).push(event);
 }
 const selected=[],seenEvents=new Set(),seenThreads=new Set(),seenRanks=new Set();
 for(const {rank,story} of anchors){
  if(selected.length>=INSIGHT_RANK_POLICY.storyLimit)break;
  if(seenRanks.has(rank))continue;
  seenRanks.add(rank);
  const url=newsUrl(story);
  const matches=(index.get(url)||[]).flatMap(event=>{const anchor=matchingAnchor(event,url);return anchor?[{event,anchor}]:[];});
  if(matches.length!==1)continue;
  const {event,anchor}=matches[0];
  const thread=event.continuity?.thread;
  const threadId=thread?.id;
  if(seenEvents.has(event.id)||(threadId&&seenThreads.has(threadId)))continue;
  const related=relatedOccurrences(event,anchor,byId);
  const rows=[...occurrenceRows(event,anchor),...related.flatMap(({peer,witness})=>occurrenceRows(peer,witness))];
  const angles=distinctRankedAngles(rows);
  if(angles.length<INSIGHT_RANK_POLICY.minimumDistinctAngles)continue;
  seenEvents.add(event.id);for(const {peer} of related)seenEvents.add(peer.id);
  if(threadId)seenThreads.add(threadId);
  selected.push({...event,featured:true,topStoryRank:rank,insightRank:selected.length+1,distinctAngleCount:angles.length,
    rankedAngleEvidence:angles,rankedAnchorUrl:url,rankedAt:authority.rankedAt});
 }
 return selected;
}
