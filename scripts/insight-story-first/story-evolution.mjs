// Story membership, occurrence identity and article identity are separate.
// Direct evidence only, or a constrained second witness through a verified
// occurrence or the *same* explicitly named source scope. No topic union.
import {digest} from './incremental-cache.mjs';
import {editorialStoryIdentity} from './story-identity.mjs';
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
const pairKey=(a,b)=>JSON.stringify(a<b?[a,b]:[b,a]);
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
  const peer=queryDirect(seedId),peerRows=new Map(peer.members.map(row=>[row.url,row]));
  for(const next of peer.edges){
   if(!memberTypes.has(next.type)||rows.has(next.rightUrl)||next.rightUrl===anchor.url)continue;
   const sameScope=scope&&scope===scopeOf(next);
   const occurrenceBridge=edge.type==='same-occurrence'&&next.type==='same-story';
   if(!sameScope&&!occurrenceBridge)continue;
   const candidate=peerRows.get(next.rightUrl);if(!candidate)continue;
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
 const events=[],pairEvidence=new Map();
 // Keep first witness in original traversal order, exactly as the prior scan.
 for(const link of links){const key=pairKey(link.leftUrl,link.rightUrl);if(!pairEvidence.has(key))pairEvidence.set(key,link);}
 for(const row of members){
  let compatible=null;
  for(const event of events){
   const witnesses=[];
   for(const other of event.rows){
    const key=pairKey(row.url,other.url);
    if(!pairEvidence.has(key))pairEvidence.set(key,compare(row.url,other.url));
    const witness=pairEvidence.get(key);
    if(witness?.type!=='same-occurrence')break;
    witnesses.push(witness);
   }
   if(witnesses.length===event.rows.length){compatible=event;occurrenceWitnesses.push(...witnesses);break;}
  }
  if(compatible)compatible.rows.push(row);else events.push({rows:[row]});
 }
 const occurrenceGroups=events.map(event=>({id:'occurrence-evidence:'+digest(event.rows.map(r=>r.url)),reportUrls:event.rows.map(r=>r.url),firstReportedAt:event.rows[0].publishedAt,lastReportedAt:event.rows.at(-1).publishedAt,status:event.rows.length>1?'verified-same-occurrence':'occurrence-unresolved'}));
 const storyIdentity=editorialStoryIdentity(anchor.url,paths);
 return {...initial,storyId:storyIdentity.id,storyIdentity,members,evolution:{anchorUrl:anchor.url,paths:paths.sort((a,b)=>a.url.localeCompare(b.url)),occurrenceGroups},extended,occurrenceWitnesses};
}
