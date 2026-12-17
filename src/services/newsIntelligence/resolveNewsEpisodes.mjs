import {sourceLocalParentIncidentLinks,verifiedEpisodeAnchors} from './parentIncident.mjs';
import {automaticCannotLinks,typedScopeLinks,extractEventMentions} from './eventMentions.mjs';
import {resolveEpisodes} from './episodeResolver.mjs';
import {collectSpecialistRelationships} from './specialistRelationships.mjs';
export function resolveNewsEpisodes({reports,candidates,policy,cannotLinks=[],specialistProvider=null,sourceFrames=null}){
 const frames=sourceFrames||new Map(reports.map(r=>[r.url,extractEventMentions(r,policy.mentionPolicy)]));
 if(reports.some(r=>!frames.has(r.url)))throw Error('Incomplete source mention index');
 const auto=automaticCannotLinks({reports,candidates,policy:policy.mentionPolicy,frames}),typedLinks=typedScopeLinks({reports,candidates,policy:policy.mentionPolicy,frames});
 const nonBridgingIds=candidates.filter(c=>frames.get(c.anchorUrl).multiEvent).map(c=>c.id);
 const specialist=specialistProvider?collectSpecialistRelationships({candidates,frames,...specialistProvider,policy:policy.specialistPolicy}):null;
 const parentIncidentLinks=sourceLocalParentIncidentLinks({reports,candidates,frames,baseLinks:specialist?.links,mentionPolicy:policy.mentionPolicy});
 const result=resolveEpisodes({reports,candidates,policy,cannotLinks:[...auto.links,...cannotLinks],typedLinks:[...typedLinks,...(specialist?.links||[]),...parentIncidentLinks.map(link=>({...link,weight:policy.mentionPolicy.typedLinkWeight}))],nonBridgingIds});
 return {...result,episodes:result.episodes.map(episode=>({...episode,verifiedAnchorGroups:verifiedEpisodeAnchors(episode,parentIncidentLinks)})),relationshipEvidence:{automaticConflicts:auto.links,typedLinks,parentIncidentLinks,nonBridgingIds,...(specialist?{specialist}: {})}};
}

