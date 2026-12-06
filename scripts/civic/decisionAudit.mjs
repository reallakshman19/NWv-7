import {createHash} from 'node:crypto';
// Only public producer documents; never send titles, links or free text to
// the browser journal. Bounded detail with explicit truncation.
export const CIVIC_DECISION_LIMIT=480;
export function publicDocumentDigest(doc){
 return createHash('sha256').update(JSON.stringify([doc?.occurrenceId||null,doc?.documentUrl||doc?.url||doc?.link||null,doc?.title||null,doc?.publishedAt||null])).digest('hex');
}
export function createCivicDecisionAudit(limit=CIVIC_DECISION_LIMIT){
 const rows=[];let total=0;
 const add=(phase,doc,disposition,reason,outputs=[],values={})=>{
  try{
   total++;
   if(rows.length>=limit)return;
   const recordDigest=typeof doc==='string'?doc:publicDocumentDigest(doc);
   rows.push({ordinal:total,phase,recordDigest,disposition,reasons:[reason],outputDigests:outputs.slice(0,16),values});
  }catch{/* diagnostics must not alter producer output */}
 };
 return {add,snapshot:()=>({schemaVersion:1,total,captured:rows.length,rows})};
}
export function notifyDecision(observe,reason,outputs=[]){try{observe?.(reason,outputs);}catch{/* advisory */}}
