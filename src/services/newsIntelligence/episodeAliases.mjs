// Resolve only explicitly recorded merge aliases. Split/ambiguous lineage is not
// an authorization to silently follow all successor events.
export function resolveFollowedEpisodes(registry,followedIds){
 const entries=new Map(registry.entries.map(e=>[e.id,e])),active=new Set(registry.active.map(e=>e.id)),resolved=new Map(),unresolved=[];
 for(const original of new Set(followedIds)){
  let id=original;const path=[],seen=new Set();
  for(;;){
   if(!id||seen.has(id)){unresolved.push({id:original,status:id?'cyclic-alias':'missing',path});break;}
   seen.add(id);path.push(id);
   if(active.has(id)){if(!resolved.has(id))resolved.set(id,[]);resolved.get(id).push(original);break;}
   const e=entries.get(id);
   if(e?.status!=='merged'||!e.successorId){unresolved.push({id:original,status:e?.status||'missing',path});break;}
   id=e.successorId;
  }
 }
 return {resolved,unresolved};
}
