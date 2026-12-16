import {automaticCannotLinks,typedScopeLinks,extractEventMentions} from './eventMentions.mjs';
import {resolveEpisodes} from './episodeResolver.mjs';
import {collectSpecialistRelationships} from './specialistRelationships.mjs';
export function resolveNewsEpisodes({reports,candidates,policy,cannotLinks=[],specialistProvider=null}){
 const auto=automaticCannotLinks({reports,candidates,policy:policy.mentionPolicy}),typedLinks=typedScopeLinks({reports,candidates,policy:policy.mentionPolicy}),by=new Map(reports.map(r=>[r.url,r]));
 const frames=new Map(reports.map(r=>[r.url,extractEventMentions(r,policy.mentionPolicy)]));
 const nonBridgingIds=candidates.filter(c=>frames.get(c.anchorUrl).multiEvent).map(c=>c.id);
 const specialist=specialistProvider?collectSpecialistRelationships({candidates,frames,...specialistProvider,policy:policy.specialistPolicy}):null;
 const result=resolveEpisodes({reports,candidates,policy,cannotLinks:[...auto.links,...cannotLinks],typedLinks:[...typedLinks,...(specialist?.links||[])],nonBridgingIds});
 return {...result,relationshipEvidence:{automaticConflicts:auto.links,typedLinks,nonBridgingIds,...(specialist?{specialist}: {})}};
}
