// Preserve verified typed propositions even when no narrow angle category
// exists. Use source custody, not fabricated summaries or label counts.
export function supplementTypedClaims(groups,rows,{claimKey,ownSourceText}){
 const represented=new Set(),missing=new Map();
 for(const group of groups)for(const item of group.contributions||[])for(const c of item.claims||[]){
  if(c.basis!=='role-action'&&c.actor?.length&&c.object?.length&&c.predicate)represented.add(claimKey(c));
 }
 for(const row of rows){
  const data=row.editorialEvidence;
  for(const c of [...(data?.titleClaims||[]),...(data?.excerptClaims||[])]){
   if(c.basis==='role-action'||!c.actor?.length||!c.object?.length||!c.predicate||!c.scope||!ownSourceText(row,c.scope))continue;
   const key=claimKey(c);
   if(represented.has(key))continue;
   const list=missing.get(key)||[];
   if(list.some(x=>x.row.url===row.url&&x.evidence.scope===c.scope))continue;
   list.push({row,evidence:{label:'Reported facts',scope:c.scope,basis:c.basis,modality:c.modality,polarity:c.polarity},claims:[c]});
   missing.set(key,list);
  }
 }
 if(!missing.size)return groups;
 const contributions=[...missing.values()].flat();
 return [...groups,{row:contributions[0].row,evidence:contributions[0].evidence,contributions}];
}
