// Cache only source-local mention extraction, never membership decisions.
// A corpus refresh may change rarity, retrieval or clustering; those are recomputed.
import {extractEventMentions} from './eventMentions.mjs';
export function prepareEventMentionIndex({reports,policy,previous=null,articleWitnesses=new Map()}){
 const policyKey=JSON.stringify(['event-mentions-parent-incidents-v5-strict-as-of',policy]);
 const prior=previous?.policyKey===policyKey?new Map(previous.entries):new Map();
 const entries=[],frames=new Map();let reused=0,computed=0;
 for(const r of reports){
  if(!r.url||frames.has(r.url))throw Error('Unique canonical source URLs required');
  const witness=articleWitnesses.get(r.url);
  const key=JSON.stringify([r.title,r.summary,r.eventOccurrenceId,r.incidentId,r.eventDate,witness]);
  const old=prior.get(r.url);
  const frame=old?.key===key?old.frame:extractEventMentions(r,policy,witness);
  if(old?.key===key)reused++;else computed++;
  frames.set(r.url,frame);entries.push([r.url,{key,frame}]);
 }
 return {frames,cache:{policyKey,entries},metrics:{reused,computed,retained:frames.size}};
}
