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

// Associate typed facts with the exact retained source statement, even when
// a procedure key was selected for cross-publisher editorial deduplication.
export function attachTypedStatements(days,rows,{claimKey,ownSourceText}){
 const sources=new Map(rows.map(row=>[row.url,row]));
 const normalize=t=>String(t||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const bySource=new Map();
 for(const row of sources.values()){
  const data=row.editorialEvidence,index=new Map();
  for(const c of [...(data?.titleClaims||[]),...(data?.excerptClaims||[])]){
   if(c.basis==='role-action'||!c.actor?.length||!c.object?.length||!c.predicate||!c.scope||!ownSourceText(row,c.scope))continue;
   const scope=normalize(c.scope),keys=index.get(scope)||new Set();
   keys.add(claimKey(c));index.set(scope,keys);
  }
  bySource.set(row.url,index);
 }
 return days.map(day=>({...day,angles:day.angles.map(angle=>({...angle,contributions:angle.contributions.map(item=>{
  const typedStatements=[];
  for(const st of item.sourceStatements||[]){
   if(!item.sources.some(s=>s.url===st.url&&s.publishedAt===st.publishedAt))continue;
   for(const key of bySource.get(st.url)?.get(normalize(st.text))||[])typedStatements.push({key,url:st.url,publishedAt:st.publishedAt,text:st.text});
  }
  return typedStatements.length?{...item,typedStatements}:item;
 })}))}));
}
