// Cache only source-local mention extraction, never membership decisions.
// A corpus refresh may change rarity, retrieval or clustering; those are recomputed.
import {extractEventMentions} from './eventMentions.mjs';
export function prepareEventMentionIndex({reports,policy,previous=null,articleWitnesses=new Map(),officialScopes=new Map()}){
 const policyKey=JSON.stringify(['event-mentions-parent-incidents-v7-owned-unit-locality',policy]);
 const prior=previous?.policyKey===policyKey?new Map(previous.entries):new Map();
 const entries=[],frames=new Map();let reused=0,computed=0;
 for(const r of reports){
  if(!r.url||frames.has(r.url))throw Error('Unique canonical source URLs required');
  const witness=articleWitnesses.get(r.url);
  const official=officialScopes.get(r.url);
  const key=JSON.stringify([r.title,r.summary,r.eventOccurrenceId,r.incidentId,r.eventDate,witness,official]);
  const old=prior.get(r.url);
  const frame=old?.key===key?old.frame:extractEventMentions(r,policy,witness);
  if(old?.key!==key&&official&&!frame.multiEvent&&!witness&&frame.parentIncidents.some(s=>s.binding==='explicit-facility'&&s.key===official.key&&s.unit===official.unit&&s.reportedMonthDay===official.reportedMonthDay))frame.parentIncidents=[official];
  if(old?.key===key)reused++;else computed++;
  frames.set(r.url,frame);entries.push([r.url,{key,frame}]);
 }
 return {frames,cache:{policyKey,entries},metrics:{reused,computed,retained:frames.size}};
}
