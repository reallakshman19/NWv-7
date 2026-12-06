import {newId} from './contracts.js';
// Random session-local slot per active subscription incarnation. Private IDs
// and signatures stay in this map; only random slots reach the journal.
export function createTopicScopes(idFactory=()=>newId('custom-topic')){
 let entries=new Map();const listeners=new Set();
 function reconcile(topics){
  const next=new Map();
  for(const topic of topics||[]){
   if(!topic?.id||next.size>=128)continue;
   const prior=entries.get(topic.id),signature=String(topic.query||topic.name||'')+'|'+JSON.stringify(topic.options||{});
   next.set(topic.id,prior?.signature===signature?prior:{signature,scope:idFactory()});
  }
  const same=next.size===entries.size&&[...next].every(([id,row])=>entries.get(id)===row);
  if(!same){entries=next;for(const listener of listeners){try{listener();}catch{/* advisory */}}}
  return [...entries.values()].map(row=>row.scope);
 }
 return {reconcile,get:id=>entries.get(id)?.scope||null,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
}
export const topicScopes=createTopicScopes();
