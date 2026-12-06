import {createHash} from 'node:crypto';
export const CIVIC_DECISION_LIMIT=480;
const phases=['join','enrichment','recognition','merge'];
export function publicDocumentDigest(doc){
 return createHash('sha256').update(JSON.stringify([doc?.occurrenceId||null,doc?.documentUrl||doc?.url||doc?.link||null,doc?.title||null,doc?.publishedAt||null])).digest('hex');
}
export function createCivicDecisionAudit(limit=CIVIC_DECISION_LIMIT){
 const rows=[],phaseCounts={},phaseCaptured={};let total=0;
 // Reserve capacity for downstream decisions: hundreds of input joins
 // must not consume every row before recognition or reconciliation.
 const capacity=Math.max(1,Math.floor(limit/phases.length));
 function count(phase){total++;phaseCounts[phase]=(phaseCounts[phase]||0)+1;}
 const add=(phase,doc,disposition,reason,outputs=[],values={})=>{
  try{
   count(phase);
   if(rows.length>=limit||(phaseCaptured[phase]||0)>=capacity)return;
   const recordDigest=typeof doc==='string'?doc:publicDocumentDigest(doc);
   rows.push({ordinal:total,phase,recordDigest,disposition,reasons:[reason],outputDigests:outputs.slice(0,16),values});
   phaseCaptured[phase]=(phaseCaptured[phase]||0)+1;
  }catch{/* advisory */}
 };
 return {add,omit:phase=>count(phase),snapshot:()=>({schemaVersion:1,total,captured:rows.length,phaseCounts,phaseCaptured,rows})};
}
export function notifyDecision(observe,reason,outputs=[]){try{observe?.(reason,outputs);}catch{/* advisory */}}
