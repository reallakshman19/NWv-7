// Story membership, occurrence identity and article identity are separate.
// Direct evidence only, or a constrained second witness through a verified
// occurrence or the *same* explicitly named source scope. No topic union.
import {digest} from './incremental-cache.mjs';
const memberTypes=new Set(['same-story','same-occurrence','same-report']);
const scopeOf=edge=>{
 if(edge.type!=='same-story')return null;
 if(edge.storyKey)return JSON.stringify(['qualified',edge.storyKey]);
 const witness=edge.evidence?.[0];
 // A jurisdiction or generic incident family alone is not a durable identity.
 if(edge.basis==='typed source-local event reference'&&
    witness?.family==='named-instrument'&&witness.identity?.length)
  return JSON.stringify(['instrument',witness.identity]);
 return null;
};
const order=(a,b)=>a.publishedAt-b.publishedAt||a.url.localeCompare(b.url);
const byPair=(edges,a,b)=>edges.find(e=>(e.leftUrl===a&&e.rightUrl===b)||(e.leftUrl===b&&e.rightUrl===a));
export function evolveStory(initial,{lookup,queryDirect,compare}){
 const anchor=initial.anchor;
 if(!anchor)return initial;
 const rows=new Map(initial.members.map(r=>[r.url,r]));
 const direct=initial.edges.filter(e=>memberTypes.has(e.type));
 const paths=direct.map(edge=>({url:edge.rightUrl,via:null,basis:edge.basis,relation:edge.type,scope:scopeOf(edge)}));
 const links=[...direct],extended=[],occurrenceWitnesses=[];
 const directScopes=[...new Set(direct.map(scopeOf).filter(Boolean))];
 // Freeze the initial seeds. Newly admitted reports never become another
 // expansion seed. Both hops must have inspectable source-level witnesses.
 for(const edge of direct){
  const scope=directScopes.length===1?scopeOf(edge):null;
  if(edge.type!=='same-occurrence'&&!scope)continue;
  const seedId=lookup(edge.rightUrl);if(!seedId)continue;
  const peer=queryDirect(seedId);
  for(const next of peer.edges){
   if(!memberTypes.has(next.type)||rows.has(next.rightUrl)||next.rightUrl===anchor.url)continue;
   const sameScope=scope&&scope===scopeOf(next);
   const occurrenceBridge=edge.type==='same-occurrence'&&next.type==='same-story';
   if(!sameScope&&!occurrenceBridge)continue;
   const candidate=peer.members.find(r=>r.url===next.rightUrl);if(!candidate)continue;
   // A direct anchor relationship, if established, is preferred. Otherwise
   // retain the two specific source witnesses, never claim same occurrence.
   const witnessed=compare(anchor.url,candidate.url);
   if(witnessed&&memberTypes.has(witnessed.type)){
    rows.set(candidate.url,candidate);links.push(witnessed);
    paths.push({url:candidate.url,via:null,basis:witnessed.basis,relation:witnessed.type,scope:scopeOf(witnessed)});
    extended.push({url:candidate.url,direct:witnessed});
   }else{
    rows.set(candidate.url,candidate);links.push(next);
    paths.push({url:candidate.url,via:edge.rightUrl,basis:sameScope?'same explicit story scope':'verified occurrence with direct development',relation:'same-story',scope:sameScope?scope:null});
    extended.push({url:candidate.url,first:edge,second:next});
   }
  }
 }
 const members=[...rows.values()].sort(order);
 // Occurrences are conservative complete-link groups. Unknown occurrence
 // identity remains separate; report dates never imply different events.
 const events=[];
 for(const row of members){
  let compatible=null;
  for(const event of events){
   const witnesses=event.rows.map(other=>byPair(links,row.url,other.url)||compare(row.url,other.url));
   if(witnesses.every(w=>w?.type==='same-occurrence')){compatible=event;occurrenceWitnesses.push(...witnesses);break;}
  }
  if(compatible)compatible.rows.push(row);else events.push({rows:[row]});
 }
 const occurrenceGroups=events.map(event=>({id:'occurrence-evidence:'+digest(event.rows.map(r=>r.url)),reportUrls:event.rows.map(r=>r.url),firstReportedAt:event.rows[0].publishedAt,lastReportedAt:event.rows.at(-1).publishedAt,status:event.rows.length>1?'verified-same-occurrence':'occurrence-unresolved'}));
 const scopes=[...new Set(paths.map(p=>p.scope).filter(Boolean))];
 const storyId=scopes.length===1?'story-scope:'+digest(scopes[0]):initial.storyId.startsWith('event:')?'story-report:'+digest(anchor.url):initial.storyId;
 return {...initial,storyId,members,evolution:{anchorUrl:anchor.url,paths:paths.sort((a,b)=>a.url.localeCompare(b.url)),occurrenceGroups},extended,occurrenceWitnesses};
}
