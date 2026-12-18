// Explicit producer-side shadow only; uses genuine current rank authority and
// Insight candidate pool. Never replaces the live manifest or Main ranking.
import {prepareEventMentionIndex} from '../../src/services/newsIntelligence/eventMentionIndex.mjs';
import {buildRawNeighborhoods} from '../../src/services/newsIntelligence/rawNeighborhoods.mjs';
import {resolveNewsEpisodes} from '../../src/services/newsIntelligence/resolveNewsEpisodes.mjs';
import {reconcileEpisodeRegistry} from '../../src/services/newsIntelligence/episodeRegistry.mjs';
import {eligibleArticleWitnesses,eligiblePastWeekdayCandidates,eligiblePublicationClocks} from '../../src/services/newsIntelligence/articleWitnesses.mjs';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {buildConsumerShadow} from '../../src/services/newsIntelligence/consumerShadow.mjs';
import {publicationEpisodeCores} from '../../src/services/insightIncidentAuthority.mjs';
import {createSpecialistProvider} from './specialist-provider.mjs';
export async function buildNewsIntelligenceShadow({server,records,referenceMs,semantic,policy,sourcePolicy,activeLimit,mainRows,insightRows,buzzRows,followedIds,storyLimit,canonicalUrl,previous,articleWitnessLedger=null,officialScopes=new Map(),namespace="cnie-shadow",witnessReferenceMs=referenceMs}){
 if(!Number.isInteger(activeLimit)||activeLimit<1||!Array.isArray(followedIds))throw Error('Explicit shadow workload required');
 const reports=projectLedgerAt([records],referenceMs,sourcePolicy.historyHours),by=new Map(reports.map(r=>[r.url,r]));
 const active=[...reports].sort((a,b)=>b.publishedAt-a.publishedAt||a.url.localeCompare(b.url)).slice(0,activeLimit);
 // Preserve the actual consumer anchors, including eligible historical ranked
 // articles outside the active acquisition slice. Unknown URLs stay unresolved.
 const consumerUrls=[...mainRows,...insightRows,...buzzRows].map(r=>canonicalUrl(r.anchorUrl||r.url||r.link)).filter(u=>by.has(u));
 const readerIncidentMode=namespace==='cnie-insight'||namespace==='cnie-insight-witness-shadow';
 const readerScopes=new Map();
 if(readerIncidentMode)for(const row of insightRows){
  const members=(row.memberUrls??[]).map(canonicalUrl).filter(u=>by.has(u));
  for(const url of [row.anchorUrl,...(row.rankAnchors??[]).map(a=>a.url)].map(canonicalUrl).filter(u=>by.has(u))){
   if(!readerScopes.has(url))readerScopes.set(url,new Set());
   for(const member of members)readerScopes.get(url).add(member);
  }
 }
 const activeUrls=[...new Set([...active.map(r=>r.url),...consumerUrls,...readerScopes.keys()])].sort();
 const articleWitnesses=eligibleArticleWitnesses(articleWitnessLedger,reports,witnessReferenceMs);
 const publicationClocks=eligiblePublicationClocks(articleWitnessLedger,reports,witnessReferenceMs);
 const pastWeekdayCandidates=eligiblePastWeekdayCandidates(articleWitnessLedger,reports,witnessReferenceMs);
 const source=prepareEventMentionIndex({reports,policy:policy.mentionPolicy,previous:previous?.mentions,articleWitnesses,officialScopes});
 const raw=buildRawNeighborhoods({reports,activeUrls,policy:policy.rawPolicy,mentionPolicy:policy.mentionPolicy,stopWords:policy.stopWords,frames:source.frames});
 const specialist=await createSpecialistProvider({server,reports,referenceMs,policy:sourcePolicy,semantic,activeUrls,activeLimit:policy.specialistPolicy.retrievalLimit,previous:previous?.specialist});
 // Preserve exact reader briefing scopes as retrieval evidence; parent rules
 // still decide whether a source can witness incident identity.
 const candidates=readerIncidentMode?raw.candidates.filter(c=>readerScopes.has(c.anchorUrl)).map(c=>({...c,memberUrls:[...new Set([...c.memberUrls,...readerScopes.get(c.anchorUrl)??[]])].sort()})):raw.candidates;
 // Acquire and retrieve broadly, but non-eligible reports act as witnesses, not reader cards.
 const resolution=resolveNewsEpisodes({reports,candidates,policy,specialistProvider:specialist,sourceFrames:source.frames});
 const episodes=readerIncidentMode?publicationEpisodeCores(resolution.episodes,candidates):resolution.episodes;
 const registry=reconcileEpisodeRegistry({prior:previous?.registry,snapshot:{id:namespace+':'+witnessReferenceMs,referenceMs:witnessReferenceMs},episodes,namespace,retentionHours:sourcePolicy.historyHours});
 const consumers=buildConsumerShadow({registry,mainRows,insightRows,buzzRows,followedIds,storyLimit,canonicalUrl});
 const incidentEvidence=readerIncidentMode?{parentLinks:resolution.relationshipEvidence.parentIncidentLinks??[],verifiedCores:episodes.map(e=>e.verifiedAnchorUrls)}:null;
 return {publication:{version:policy.version,referenceMs,mode:'shadow-only',registry,consumers,metrics:{activeAcquisition:active.length,consumerAnchors:new Set(consumerUrls).size,resolvedAnchors:activeUrls.length,articleWitnessCount:articleWitnesses.size,pastWeekdayCandidateCount:pastWeekdayCandidates.size,sourcePublicationClockCount:publicationClocks.size,raw:raw.metrics,mentionIndex:source.metrics,specialist:specialist.metrics(),resolution:resolution.metrics,relationshipEvidence:resolution.relationshipEvidence.specialist.metrics}},cache:{registry,mentions:source.cache,specialist:specialist.snapshot(),...(incidentEvidence?{incidentEvidence}:{})}};
}

