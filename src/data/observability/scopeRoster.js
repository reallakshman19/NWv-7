// Local consumer roster; not a producer policy, persisted preference or receipt.
// A removed scope remains in observed history. Re-activation requires a new
// observation (not a synthetic recovery of an old incident).
const safe=/^[A-Za-z0-9_.:-]{1,96}$/;
const modules=new Set(['weather','civic','following']);
export const isRosterTracked=(row)=>row.moduleId==='weather'&&row.scopeId!=='default'&&row.scopeId!=='unknown'||
 row.moduleId==='civic'&&row.scopeId!=='default'&&row.scopeId!=='unknown'||
 row.moduleId==='following'&&row.operation==='topic-lookup';
export function createScopeRoster(clock=Date.now){
 let snapshot=Object.freeze({});const listeners=new Set(),owners=new Map(),seen=new Map();
 function emit(){for(const listener of listeners){try{listener();}catch{/* advisory */}}}
 function update(moduleId,ids,owner){
  if(!modules.has(moduleId))return;
  const active=[...new Set(ids.filter(id=>typeof id==='string'&&safe.test(id)))].slice(0,128).sort();
  const old=snapshot[moduleId],same=old&&active.length===old.ids.length&&active.every((v,i)=>v===old.ids[i]);
  owners.set(moduleId,owner);
  if(same)return;
  const known=seen.get(moduleId)||new Set(),cutoffs=Object.create(null);
  for(const id of active){
   if(old?.ids.includes(id))cutoffs[id]=old.cutoffs[id]||0;
   else cutoffs[id]=known.has(id)?clock():0;
   known.add(id);
  }
  // Public city registry bounded; anonymous topic IDs never reused.
  if(known.size>512){for(const id of known){if(!active.includes(id))known.delete(id);if(known.size<=512)break;}}
  seen.set(moduleId,known);
  snapshot=Object.freeze({...snapshot,[moduleId]:Object.freeze({ids:Object.freeze(active),cutoffs:Object.freeze(cutoffs)})});emit();
 }
 function release(moduleId,owner){if(owners.get(moduleId)!==owner)return;owners.delete(moduleId);const next={...snapshot};delete next[moduleId];snapshot=Object.freeze(next);emit();}
 return {update,release,getSnapshot:()=>snapshot,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
}
export function currentScopeRow(row,roster={}){
 const active=roster[row.moduleId];
 if(!active||!isRosterTracked(row))return true;
 return active.ids.includes(row.scopeId)&&(active.cutoffs[row.scopeId]||0)<=(row.lastResultAt??row.lastAttemptAt??0);
}
export function scopeCutoff(moduleId,id,roster={}){return roster[moduleId]?.cutoffs[id]||0;}
export const scopeRoster=createScopeRoster();
