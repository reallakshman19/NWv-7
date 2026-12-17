import {createHash} from 'node:crypto';
import {newsUrl} from '../../src/services/newsStoryIdentity.js';
import {isInsightHistoricalReport} from '../../src/services/insightRetention.js';
import {readScopedReferences,compareScopedReferences,sourceHeadlineText} from '../../src/insight/src/cluster/scopedReferences.js';
import {readSourceAssertion,compareAssertionEvidence,readEditorialEvidence,supportsEditorialClaim,editorialClaimKey} from '../../src/insight/src/cluster/sourceAssertion.js';
import {readLeadershipSuccession,compatibleSuccession} from '../../src/insight/src/cluster/leadershipSuccession.js';
import {explicitEventId,hasConflictingEventIdentity,isGenericPublisherPage} from '../../src/insight/src/cluster/eventOccurrenceIdentity.ts';
import {qualifiedThreadKey} from '../../src/services/insightStoryThread.js';
import {sourceOriginEvidence} from '../../src/services/insightSourceOrigin.js';

import {prepareEventReferences,buildEventReferenceIndex,referenceCandidates,compareEventReferences} from './event-references.mjs';
import {canonicalPropositionKey} from '../../src/services/insightPropositionSemantics.js';
import {propositionIdentity,buildObjectIndex,comparePropositions,namedObjectCandidates} from './claim-relationships.mjs';
import {digest,incrementalCache} from './incremental-cache.mjs';
import {historicalRetrievalFeatures,exactHistoricalClaim} from '../../src/services/insightHistoricalRetrievalFeatures.js';
import {INSIGHT_RANK_INTERVAL_MS} from '../../src/services/insightHistoryPolicy.js';
import {attributedTransitionClaims} from '../../src/services/insightClaimTransitions.js';
import {threadEvidence,threadCandidates,buildThreadIndex,prepareThreadWitness,threadDependencies} from './thread-witness.mjs';
import {prepareReportedContinuity,buildReportedContinuityIndex,reportedContinuityDependencies,reportedContinuityCandidates,compareReportedContinuity} from './reported-continuity.mjs';

import {buildEpisodeIndex,episodeDependencies,episodeCandidates,compareEpisodeNucleus} from './episode-nucleus.mjs';
import {buildClauseAlignmentIndex,clauseAlignmentDependencies,clauseAlignmentCandidates,compareClauseAlignment} from './issue-clause-alignment.mjs';
import {evolveStory} from './story-evolution.mjs';
import {prepareIssueFrames,buildIssueFrameIndex,issueFrameDependencies,issueFrameCandidates,compareIssueFrames} from './issue-frames.mjs';
import {prepareIssueReferences,buildIssueReferenceIndex,issueReferenceDependencies,issueReferenceCandidates,compareIssueReferences} from './issue-references.mjs';
import {prepareSourceSequences,buildSourceSequenceIndex,sequenceDependencies,sequenceCandidates,compareSourceSequences} from './source-sequences.mjs';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalized=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
// Acquisition bookkeeping is not source evidence. All editorial, identity,
// published-date and lifecycle fields remain part of the dependency.
const stableSource=({firstObservedAt,lastObservedAt,observedAt,...row})=>row;
export function projectLedgerSource(record){
  const v=record.versions.at(-1),url=newsUrl({url:v.originalUrl||record.url});
  return {...v,id:'report:'+hash(record.url),url,canonicalUrl:url,excerpt:v.summary,publisher:v.source,hidden:false};
}
export function prepareEvidence(row,editorial=readEditorialEvidence(row),referencePolicy,fullPolicy) {
  const refs=readScopedReferences(row),succession=readLeadershipSuccession(row);
  const claims=editorial.titleClaims.filter(c=>c.basis!=='role-action'&&c.actor?.length&&c.object?.length);
  const headlinePropositions=editorial.titleClaims.map(c=>propositionIdentity(c,canonicalPropositionKey(editorialClaimKey(c)))).filter(Boolean);
  const propositions=[...headlinePropositions,...editorial.excerptClaims.map(c=>propositionIdentity(c,canonicalPropositionKey(editorialClaimKey(c)))).filter(Boolean)];
  const scopes=refs.thread.map(key=>qualifiedThreadKey(key,row)).filter(Boolean);
  if(succession)scopes.push(succession.key);
  const historical=historicalRetrievalFeatures(row,editorial);
  return {row:{...row,editorialEvidence:editorial},historical,issueFrames:prepareIssueFrames(row,historical,fullPolicy),issueReferences:prepareIssueReferences(row,historical,referencePolicy),sequence:prepareSourceSequences(row,editorial,historical,referencePolicy),reportedContinuity:prepareReportedContinuity(row,historical,referencePolicy),thread:prepareThreadWitness(row,refs,scopes,attributedTransitionClaims(row)),refs,references:prepareEventReferences(row,referencePolicy),propositions,headlinePropositions,scopes:[...new Set(scopes)],succession,assertion:readSourceAssertion(row),claims,origin:sourceOriginEvidence(row),explicitId:explicitEventId(row)};
}
const relation=(type,basis,left,right,evidence=[],storyKey=null)=>({type,basis,storyKey,evidence,leftUrl:left.row.url,rightUrl:right.row.url,leftTitle:left.row.title,rightTitle:right.row.title});
// These are bounded, inspectable source relationships, not inferred facts.
// Retrieval similarity is never accepted as membership or occurrence proof.
export function classifyEvidence(left,right,retrieval=null,objectIndex=null,policy=null,referenceIndex=null,threadIndex=null,reportedIndex=null,sequenceIndex=null,issueIndex=null,frameIndex=null,clauseIndex=null,episodeIndex=null){
  const a=left.row,b=right.row;
  if(a.url&&a.url===b.url)return relation('same-report','canonical article identity',left,right);
  if(left.origin.agency&&left.origin.agency===right.origin.agency&&normalized(a.title)===normalized(b.title)&&normalized(a.summary)===normalized(b.summary))return relation('same-report','exact text with same attributed wire origin',left,right,[left.origin.agency]);
  const common=compareScopedReferences(left.refs,right.refs);
  const occurrenceConflict=hasConflictingEventIdentity(a,b);
  const typed=compareAssertionEvidence(left.assertion,right.assertion);
  const equalClaims=left.claims.filter(c=>right.claims.some(d=>supportsEditorialClaim(c,d)));
  const shared=left.scopes.filter(key=>right.scopes.includes(key)&&(!key.startsWith('leadership-succession:')||compatibleSuccession(left.succession,right.succession)));
  const age=Math.abs(a.publishedAt-b.publishedAt);
  const directScopes=common.direct.filter(key=>!key.startsWith('exact-headline:'));
  const exactHeadline=normalized(sourceHeadlineText(a.title))===normalized(sourceHeadlineText(b.title))&&common.direct.some(key=>key.startsWith('exact-headline:'));
  if(!occurrenceConflict&&age<=INSIGHT_RANK_INTERVAL_MS&&exactHeadline&&left.origin.agency&&left.origin.agency===right.origin.agency){
    const relayText=row=>normalized(row.summary).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const headlineText=row=>normalized(sourceHeadlineText(row.title)).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const headlineOnly=(row,origin)=>origin.relay&&(!row.summary||relayText(row)===headlineText(row)||relayText(row)===headlineText(row)+' '+origin.agency||relayText(row)===relayText({...row,summary:row.title}));
    if(relayText(a)===relayText(b)||headlineOnly(a,left.origin)||headlineOnly(b,right.origin))return relation('same-report','same credited wire headline and source text or headline-only relay',left,right,[left.origin.agency]);
  }
  // A credited headline-only wrapper may support story association with an
  // exact direct headline even if its original agency is unknown. Do not
  // call it the same report or independent corroboration without credit.
  if(!occurrenceConflict&&age<=INSIGHT_RANK_INTERVAL_MS&&exactHeadline&&left.origin.relay!==right.origin.relay){
    const relay=left.origin.relay?left:right,original=left.origin.relay?right:left;
    const normText=s=>normalized(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const headline=normText(sourceHeadlineText(relay.row.title)),summary=normText(relay.row.summary);
    if(relay.origin.agency&&!original.origin.agency&&(!summary||summary===headline||summary===headline+' '+relay.origin.agency||summary===normText(relay.row.title)))return relation('same-story','credited relay and exact direct headline; original agency unverified',left,right,[relay.origin.agency]);
  }
  if(!occurrenceConflict&&left.explicitId&&left.explicitId===right.explicitId)return relation('same-occurrence','explicit source occurrence identifier',left,right,[left.explicitId]);
  if(!occurrenceConflict&&typed.relation==='same'&&left.assertion?.date&&left.assertion.date===right.assertion?.date&&equalClaims.length)return relation('same-occurrence','same dated typed assertion',left,right,equalClaims.map(c=>c.scope));
  if(shared.length===1&&left.scopes.length===1&&right.scopes.length===1)return relation('same-story','qualified shared source scope',left,right,shared,shared[0]);
  // Mature source-local witnesses, not topic similarity. Distinct dated
  // occurrences stay separate; a direct typed development is story-level.
  const sequence=compareSourceSequences(left,right,sequenceIndex,INSIGHT_RANK_INTERVAL_MS,occurrenceConflict);
  if(sequence&&!shared.length)return relation('same-story',sequence.basis,left,right,sequence.evidence);
  const continuing=threadEvidence(left,right,threadIndex,INSIGHT_RANK_INTERVAL_MS,occurrenceConflict);
  if(continuing&&!shared.length)return relation('same-story',continuing.basis,left,right,continuing.evidence);
  if(!shared.length){const response=compareReportedContinuity(left,right,reportedIndex,INSIGHT_RANK_INTERVAL_MS,occurrenceConflict);if(response)return relation('same-story',response.basis,left,right,response.evidence);}
  if(!occurrenceConflict&&!shared.length){
    if(age<=INSIGHT_RANK_INTERVAL_MS&&directScopes.length===1)return relation('same-story','direct source-scoped action',left,right,directScopes);
    if(left.historical&&right.historical&&exactHistoricalClaim(left.historical,right.historical,age))return relation('same-story','exact source-local historical claim',left,right,equalClaims.map(c=>c.scope));
    const x=left.assertion,y=right.assertion;
    if(x&&y&&['same','thread'].includes(typed.relation)&&x.actor.length>=2&&x.object.length>=2&&(age<=INSIGHT_RANK_INTERVAL_MS||x.date&&x.date===y.date)&&!(x.date&&y.date&&x.date!==y.date))return relation('same-story','exact typed actor/action/object continuity',left,right,typed.evidence);
    const legal=common.thread.filter(k=>k.startsWith('tribunal-disclosure-order:'));
    if(age<=INSIGHT_RANK_INTERVAL_MS&&legal.length===1)return relation('same-story','direct scoped legal proceeding',left,right,legal);
  }
  if(policy&&!occurrenceConflict&&!shared.length){
    const witness=comparePropositions(left,right,objectIndex,policy);
    if(witness)return relation(witness.type,witness.basis,left,right,[witness.evidence]);
  }
  if(referenceIndex&&!shared.length){
    const witness=compareEventReferences(left,right,referenceIndex);
    // Distinct occurrences can belong to a named proceeding, not an incident or visit.
    if(witness&&(!occurrenceConflict||['named-instrument','government-funding','legislative-process'].includes(witness.evidence.family)))
      return relation(witness.type,witness.basis,left,right,[witness.evidence]);
  }
  if(!shared.length){const issue=compareIssueReferences(left,right,issueIndex,INSIGHT_RANK_INTERVAL_MS,occurrenceConflict);if(issue)return relation('same-story',issue.basis,left,right,issue.evidence,issue.key);}
  if(!shared.length){const frame=compareIssueFrames(left,right,frameIndex,INSIGHT_RANK_INTERVAL_MS,occurrenceConflict);if(frame)return relation('same-story',frame.basis,left,right,frame.evidence);}
  if(!shared.length){const clause=compareClauseAlignment(left,right,clauseIndex,occurrenceConflict);if(clause)return relation(clause.type,clause.basis,left,right,clause.evidence,clause.storyKey);}
  if(!shared.length){const episode=compareEpisodeNucleus(left,right,episodeIndex,occurrenceConflict);if(episode)return relation(episode.type,episode.basis,left,right,episode.evidence,episode.storyKey);}
  if(shared.length>0)return relation('uncertain','multiple source scopes require disambiguation',left,right,shared);
  // A conflicting event identity does not by itself prove two events are
  // unrelated as a continuing story. Never discard separate occurrences.
  if(occurrenceConflict)return relation('uncertain','distinct or conflicting occurrence identity',left,right,common.direct);
  if(typed.relation==='same'||typed.relation==='thread'||typed.relation==='related'||common.direct.length||common.thread.length||equalClaims.length)return relation('related-context','source relationship without qualified story identity',left,right,[...typed.evidence,...common.direct,...common.thread,...equalClaims.map(c=>c.scope)]);
  if(retrieval)return relation('uncertain','retrieval candidate; source membership unresolved',left,right);
  return relation('uncertain','no discriminating source evidence',left,right);
}
// Full ledger scope index is built independently of ranked anchors. No
// connected-component or transitive merge: a shared scope is an explicit
// identity, ambiguous multi-scope reports are never used as bridge members.
export function buildEvidenceGraph(records,referenceMs,historyHours,policy,previousCache,previousRelationships,{clauseAlignment=true,episodeAssociation=true}={}) {
  const prepared=new Map(),byCanonical=new Map(),scopeGroups=new Map(),direct=new Map(),sourceKeys=new Map();
  const cached=previousCache&&Array.isArray(previousCache.entries)&&previousCache.version===policy?.relationshipVersion&&previousCache.digest===hash(previousCache.entries)?new Map(previousCache.entries):new Map();
  const entries=[];let reused=0,computed=0;
  const evidencePolicy=digest(policy||null);
  const add=(map,key,id)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(id);};
  for(const record of records){
    const row=projectLedgerSource(record);
    if(!row.url||!isInsightHistoricalReport(row,referenceMs,historyHours)||isGenericPublisherPage(row))continue;
    const key=hash([record.url,stableSource(row),evidencePolicy]);
    const prior=cached.get(key);
    // Cache fully prepared immutable source evidence, not only the parser output.
    const value=prior?.prepared?{...prior.prepared,row:{...row,editorialEvidence:prior.editorial}}:prepareEvidence(row,readEditorialEvidence(row),policy?.referenceIdentity,policy);
    if(prior?.prepared)reused++;else computed++;
    const {row:preparedRow,...features}=value;
    entries.push([key,prior?.prepared?prior:{editorial:preparedRow.editorialEvidence,prepared:features}]);
    prepared.set(record.url,value);sourceKeys.set(record.url,key);
    add(byCanonical,row.url,record.url);
    if(value.scopes.length===1)add(scopeGroups,value.scopes[0],record.url);
    if(value.explicitId)add(direct,'event:'+value.explicitId,record.url);
    for(const key of value.refs.direct)add(direct,'scope:'+key,record.url);
    for(const key of value.refs.thread.filter(k=>k.startsWith('tribunal-disclosure-order:')))add(direct,'scope:'+key,record.url);
    for(const key of value.historical.keys.filter(k=>k.startsWith('claim:')))add(direct,key,record.url);
    for(const claim of value.claims)add(direct,'claim:'+editorialClaimKey(claim),record.url);
  }
  const objectIndex=buildObjectIndex(prepared);
  const referenceIndex=buildEventReferenceIndex(prepared,policy?.referenceIdentity);
  const threadIndex=buildThreadIndex(prepared,policy?.identity,policy);
  const reportedIndex=buildReportedContinuityIndex(prepared,policy);
  const sequenceIndex=buildSourceSequenceIndex(prepared,policy);
  const issueIndex=buildIssueReferenceIndex(prepared,policy);
  const frameIndex=buildIssueFrameIndex(prepared,policy);
  const episodeIndex=episodeAssociation?buildEpisodeIndex(prepared,policy):null;
  const clauseIndex=clauseAlignment?buildClauseAlignmentIndex(prepared,policy.identity):null;
  // Pair classification depends on both source rows, policy and corpus rarity
  // decisions. Invalidate affected pairs if a name/object crosses a threshold.
  const relationCache=incrementalCache(previousRelationships,digest(['pair-v19',policy,clauseAlignment,episodeAssociation]));
  const dependencies=new Map();
  function dependency(id,value){
    if(dependencies.has(id))return dependencies.get(id);
    const objectRarity=[...new Set(value.propositions.flatMap(p=>p.object))].sort().map(t=>[t,(objectIndex.frequency.get(t)||0)/objectIndex.size<=policy?.identity?.maxObjectDocumentFraction]);
    const referenceRarity=[...new Set(value.references.flatMap(r=>r.names))].sort().map(n=>[n,(referenceIndex.frequency.get(n)||0)/referenceIndex.size<=policy?.referenceIdentity?.maxDocumentFraction]);
    const result=digest([id,sourceKeys.get(id),objectRarity,referenceRarity,threadDependencies(value,threadIndex),reportedContinuityDependencies(value,reportedIndex),sequenceDependencies(value,sequenceIndex),issueReferenceDependencies(value,issueIndex),issueFrameDependencies(value,frameIndex),clauseIndex?clauseAlignmentDependencies(value,clauseIndex):[],episodeIndex?episodeDependencies(value,episodeIndex):[]]);dependencies.set(id,result);return result;
  }
  const lookup=url=>{const ids=byCanonical.get(newsUrl({url}));return ids?.size===1?[...ids][0]:null;};
  function query(id,retrieved=[]){
    const anchor=prepared.get(id);if(!anchor)return {anchor:null,edges:[],members:[]};
    const candidates=new Map(retrieved.map(row=>[row.url,row]));
    if(anchor.scopes.length===1)for(const peer of scopeGroups.get(anchor.scopes[0])||[])if(!candidates.has(peer))candidates.set(peer,null);
    if(anchor.explicitId)for(const peer of direct.get('event:'+anchor.explicitId)||[])if(!candidates.has(peer))candidates.set(peer,null);
    for(const key of [...anchor.refs.direct,...anchor.refs.thread.filter(k=>k.startsWith('tribunal-disclosure-order:'))].map(k=>'scope:'+k).concat(anchor.historical.keys.filter(k=>k.startsWith('claim:'))))for(const peer of direct.get(key)||[])if(!candidates.has(peer))candidates.set(peer,null);
    for(const claim of anchor.claims)for(const peer of direct.get('claim:'+editorialClaimKey(claim))||[])if(!candidates.has(peer))candidates.set(peer,null);
    for(const claim of anchor.propositions)for(const peer of objectIndex.postings.get(JSON.stringify(claim.object))||[])if(!candidates.has(peer))candidates.set(peer,null);
    for(const peer of namedObjectCandidates(anchor,objectIndex,policy?.identity))if(!candidates.has(peer))candidates.set(peer,null);
    if(episodeIndex)for(const peer of episodeCandidates(anchor,episodeIndex))if(!candidates.has(peer))candidates.set(peer,null);
    if(clauseIndex)for(const peer of clauseAlignmentCandidates(anchor,clauseIndex))if(!candidates.has(peer))candidates.set(peer,null);
    for(const peer of issueFrameCandidates(anchor,frameIndex))if(!candidates.has(peer))candidates.set(peer,null);
    for(const peer of issueReferenceCandidates(anchor,issueIndex))if(!candidates.has(peer))candidates.set(peer,null);
    for(const peer of sequenceCandidates(anchor,sequenceIndex))if(!candidates.has(peer))candidates.set(peer,null);
    for(const peer of reportedContinuityCandidates(anchor,reportedIndex))if(!candidates.has(peer))candidates.set(peer,null);
    for(const peer of threadCandidates(anchor,threadIndex))if(!candidates.has(peer))candidates.set(peer,null);
    for(const peer of referenceCandidates(anchor,referenceIndex))if(!candidates.has(peer))candidates.set(peer,null);
    const edges=[],members=[anchor.row];
    for(const [other,signal] of candidates){
      const peer=prepared.get(other);if(!peer||other===id)continue;
      const pairKey=digest([dependency(id,anchor),dependency(other,peer),Boolean(signal)]);
      const edge=relationCache.get(pairKey,()=>classifyEvidence(anchor,peer,signal,objectIndex,policy?.identity,referenceIndex,threadIndex,reportedIndex,sequenceIndex,issueIndex,frameIndex,clauseIndex,episodeIndex));
      edges.push({...edge,retrieval:signal?.channels||null});
      if(['same-occurrence','same-story','same-report'].includes(edge.type))members.push(peer.row);
    }
    return {anchor:anchor.row,storyId:anchor.scopes.length===1?'scope:'+hash(anchor.scopes[0]):anchor.explicitId?'event:'+hash(anchor.explicitId):'report:'+hash(id),edges,members};
  }
  // Compare using exactly the same production classifier and cache. No
  // new similarity threshold; direct expansion uses full archive indexes.
  const compare=(leftUrl,rightUrl)=>{
    const leftId=lookup(leftUrl),rightId=lookup(rightUrl),left=prepared.get(leftId),right=prepared.get(rightId);
    if(!left||!right||leftId===rightId)return null;
    return relationCache.get(digest([dependency(leftId,left),dependency(rightId,right),false]),()=>classifyEvidence(left,right,null,objectIndex,policy?.identity,referenceIndex,threadIndex,reportedIndex,sequenceIndex,issueIndex,frameIndex,clauseIndex,episodeIndex));
  };
  const directQueries=new Map();
  const queryDirect=id=>{if(!directQueries.has(id))directQueries.set(id,query(id,[]));return directQueries.get(id);};
  const evolve=result=>evolveStory(result,{lookup,queryDirect,compare});
  const unchanged=previousCache?.entries?.length===entries.length&&entries.every(([key,value],i)=>previousCache.entries[i][0]===key&&previousCache.entries[i][1]===value);
  const cache=unchanged?previousCache:{version:policy?.relationshipVersion,digest:hash(entries),entries};
  return {lookup,query,compare,evolve,prepared,scopeGroups,clauseIndex,episodeIndex,relationshipCache:()=>relationCache.snapshot(),cache,metrics:{reports:prepared.size,qualifiedScopes:scopeGroups.size,propositionObjects:objectIndex.postings.size,eventReferenceKeys:referenceIndex.postings.size,issueReferenceKeys:issueIndex.postings.size,issueFrameKeys:frameIndex.postings.size,editorialCache:{reused,computed},relationshipCache:relationCache.metrics,ambiguousCanonical:[...byCanonical.values()].filter(v=>v.size>1).length}};
}
