// Continuing-story identity is separate from occurrence identity. Only
// qualified source scopes and direct explicit report anchors create a group.
import {explicitSearchDay} from '../insight/src/cluster/ongoingEpisodeScope.js';
export function qualifiedThreadKey(key,row){
 const title=String(row?.title||'');
 if(key.startsWith('wildlife-search-site-species:')){
  const stamp=Number(row?.publishedAt),day=explicitSearchDay(row);
  // Derived publication-day scope is only a continuity discriminator; it is
  // not an asserted incident date. An unnumbered search remains related-only.
  return Number.isFinite(stamp)&&stamp>0&&day>0?key+'|reported-search-origin:'+String(Math.floor(stamp/86400000)-day+1):null;
 }
 if(key.startsWith('named-twin-hazard:')){
  const stamp=Number(row?.publishedAt);return Number.isFinite(stamp)&&stamp>0?key+'|'+new Date(stamp).getUTCFullYear():null;
 }
 if(key.startsWith('regulatory-filing:')){
  const period=String.raw`(?:Q([1-4])\s*(?:FY\s*)?(20\d{2})|(20\d{2})\s*Q([1-4]))`;
  const patterns=[new RegExp(String.raw`\b`+period+String.raw`\s+(?:delayed\s+)?10[- ]Q\b`,'gi'),new RegExp(String.raw`\b10[- ]Q(?:\s+(?:filing|report))?\s+(?:for|of)\s+`+period+String.raw`\b`,'gi')];
  const periods=[...new Set(patterns.flatMap(pattern=>[...title.matchAll(pattern)].map(m=>(m[2]||m[3])+'-Q'+(m[1]||m[4]))))];
  return periods.length===1?key+'|'+periods[0]:null;
 }
 if(key.startsWith('named-hazard:')){
  const basins=[...new Set([...title.matchAll(/\b(?:north atlantic|south atlantic|north pacific|south pacific|bay of bengal|arabian sea|indian ocean)\b/gi)].map(m=>m[0].toLowerCase()))];
  return basins.length===1?key+'|'+basins[0]:null;
 }
 return null;
}
const add=(map,key,id)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(id);};
const scopes=row=>[...new Set((row.scopeReferences||[]).map(ref=>ref.identityKey).filter(Boolean))];
export function assignStoryThreads(records,_previous,activeIds){
 const active=new Set(activeIds);
 const candidates=new Map(),byKey=new Map(),byId=new Map();
 const eligible=records.filter(row=>!row.retiredAmbiguous);
 for(const row of eligible){
  byId.set(row.id,row);
  for(const key of [...(row.keys||[]),...(row.historicalKeys||[])])add(byKey,key,row.id);
  for(const key of scopes(row))add(candidates,row.id,'thread:scope:'+encodeURIComponent(key));
  // Rebuild identity only from retained scope or direct witnesses below.
  // A prior identifier alone must not resurrect an expired or withdrawn edge.
 }
 for(const row of eligible){
  if(!active.has(row.id))continue;
  for(const ref of row.refs||[]){
   const ids=byKey.get(ref);
   if(ids?.size!==1)continue;
   const [anchorId]=ids;
   if(anchorId===row.id)continue;
   const anchor=byId.get(anchorId);
   if(!anchor||anchor.scopeReferences?.length||row.scopeReferences?.length)continue;
   // Do not inherit an anchor's neighbor identity or apply transitive closure.
   const key='thread:anchor:'+encodeURIComponent(anchorId);
   add(candidates,row.id,key);add(candidates,anchorId,key);
  }
 }
 return records.map(row=>{
  const keys=candidates.get(row.id);
  const threadId=!row.retiredAmbiguous&&keys?.size===1?[...keys][0]:null;
  return {...row,threadId,threadBasis:threadId?(threadId.startsWith('thread:scope:')?'qualified scope':'engine-linked report reference'):null,threadAmbiguous:Boolean(!row.retiredAmbiguous&&keys?.size>1)};
 });
}
export function indexStoryThreads(registry){
 const active=new Map((registry?.active||[]).map(([parent,id])=>[id,parent]));
 const groups=new Map();
 for(const row of registry?.records||[]){
  if(!row.threadId||row.retiredAmbiguous)continue;
  if(!groups.has(row.threadId))groups.set(row.threadId,{id:row.threadId,basis:row.threadBasis,occurrences:[]});
  groups.get(row.threadId).occurrences.push({id:row.id,parentId:active.get(row.id)||null,headline:row.headline,observedAt:row.observedAt,firstObservedAt:row.firstObservedAt||row.observedAt,source:row.source||null,sourceObservations:row.sourceObservations||[],observations:row.observations||[]});
 }
 for(const group of groups.values())group.occurrences.sort((a,b)=>a.observedAt-b.observedAt||a.id.localeCompare(b.id));
 return groups;
}
