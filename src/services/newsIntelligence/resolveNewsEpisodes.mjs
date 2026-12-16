import {automaticCannotLinks,typedScopeLinks,extractEventMentions} from './eventMentions.mjs';
import {resolveEpisodes} from './episodeResolver.mjs';
export function resolveNewsEpisodes({reports,candidates,policy,cannotLinks=[]}){
 const auto=automaticCannotLinks({reports,candidates,policy:policy.mentionPolicy}),typedLinks=typedScopeLinks({reports,candidates,policy:policy.mentionPolicy}),by=new Map(reports.map(r=>[r.url,r]));
 const nonBridgingIds=candidates.filter(c=>extractEventMentions(by.get(c.anchorUrl),policy.mentionPolicy).multiEvent).map(c=>c.id);
 const result=resolveEpisodes({reports,candidates,policy,cannotLinks:[...auto.links,...cannotLinks],typedLinks,nonBridgingIds});
 return {...result,relationshipEvidence:{automaticConflicts:auto.links,typedLinks,nonBridgingIds}};
}
