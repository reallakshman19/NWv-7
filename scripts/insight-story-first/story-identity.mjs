// Producer-only issue identity. Current source witnesses, not cached membership,
// authorize a stable key. A prior registry never promotes a report to a member.
import {digest} from './incremental-cache.mjs';
export function editorialStoryIdentity(anchorUrl,paths){
 const direct=paths.filter(p=>!p.via&&p.relation==='same-story'&&p.scope);
 const scopes=[...new Set(direct.map(p=>p.scope))].sort();
 const scope=scopes.length===1?scopes[0]:null;
 return {
  id:scope?'story-scope:'+digest(scope):'story-report:'+digest(anchorUrl),
  status:scope?'source-scoped':scopes.length>1?'ambiguous-scope':'anchor-local',
  scope,
  witnessUrls:scope?[...new Set(direct.filter(p=>p.scope===scope).map(p=>p.url))].sort():[],
  competingScopes:scopes.length>1?scopes:[]
 };
}
// Bounded to the current rank edition and its current source evidence. This
// registry includes insufficient-angle anchors, not just published stories.
export function storyIdentityRegistry(anchors,referenceMs){
 return {version:1,referenceMs,entries:anchors.filter(a=>a.storyIdentity).map(a=>({
  anchorUrl:a.anchorUrl,rank:a.rank,identity:a.storyIdentity,status:a.status
 }))};
}
