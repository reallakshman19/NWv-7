const HOUR=3600000;
const FLAGS=[
 ['resolved',/\b(?:reopened|restored|resumed|(?:lifted|cancel(?:led|ed))\s+(?:road |traffic )?(?:restrictions?|closures?|diversions?|shutdowns?)|(?:restrictions?|closures?|diversions?|shutdowns?|(?:power|water) cuts?)\s+(?:(?:will not proceed|(?:has |have )?been|is|are)\s+)?(?:lifted|cancelled|canceled))\b|اعادة فتح|عودة التيار|عودة المياه|மீண்டும் திறப்பு|மின்சாரம் மீண்டும்/iu],
 ['postponed',/\b(?:postponed|deferred|rescheduled to a later date)\b|تاجيل|ஒத்திவைப்பு/iu],
 ['updated',/\b(?:revised|amended|rescheduled|changes? to|moved to|extended (?:until|to)|(?:date|hours?|route|schedule) (?:has |have )?changed)\b|تعديل|மாற்றியமைப்பு/iu],
];
export function lifecycleIntent(title){
 return FLAGS.find(([,rx])=>rx.test(title))?.[0]||null;
}
export const stamp=row=>row.revisionAt||row.publishedAt||row.firstSeenAt||0;
export const seenStamp=row=>row.updatedAt||stamp(row);
const unique=values=>[...new Set(values.filter(Boolean))];
export const identities=row=>unique([row.id,...(row.lineageIds||[])]);
export function retirement(rows,previous,now){
 const horizon=now-7*24*HOUR;
 const result=new Map(Object.entries(previous||{}).filter(([,v])=>v>=horizon));
 for(const row of rows){
  if(!['resolved','postponed'].includes(row.status))continue;
  for(const id of identities(row)){
   const key='resolved:'+id,t=seenStamp(row);
   result.set(key,Math.max(result.get(key)||0,t));
  }
 }
 return result;
}
export function notRetired(row,retired){
 if(retired.has(row.sourceOccurrenceId))return false;
 if(['resolved','postponed'].includes(row.status))return true;
 return seenStamp(row)>Math.max(0,...identities(row).map(id=>retired.get('resolved:'+id)||0));
}
