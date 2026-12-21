// Source-file denominators are scoped to the selected import, not the
// exchange universe. Keep the latest eligible snapshot per source profile.
export const SOURCE_PROFILES={
  NSE_EQUITY:'NSE equity directory file',NSE_ETF:'NSE ETF directory file',
  BSE_CATALOGUE:'BSE catalogue file',AMFI_NAVALL:'AMFI NAVAll report metadata',
  MFAPI_FILE:'MFapi directory file (provider scope unknown)',MFAPI_HISTORY_METADATA:'MFapi scheme history identity (single scheme scope)',
  NSE_OBSERVED:'NSE dated report identities',BSE_OBSERVED:'BSE dated report identities'
};
export function sourceInventory(batch,receipt){
  if(!SOURCE_PROFILES[receipt.profile]||!batch.records.length)return null;
  const map=new Map(),dates=[];
  for(const row of batch.records){
    const claim={key:row.key,series:row.series??null,securityId:row.securityId??null,isins:[...new Set(row.isins)].sort()};
    const id=JSON.stringify(claim);
    if(!map.has(id))map.set(id,claim);
    if(row.observedSession||row.reportedDate)dates.push(row.observedSession||row.reportedDate);
  }
  // AMFI source date strings may be non-ISO; retain distinct reported dates,
  // not lexically inferred min/max or a fabricated current active status.
  return {profile:receipt.profile,fileName:receipt.fileName??null,checkedAt:receipt.checkedAt??null,
    textDigest:receipt.textDigest??null,reportDigest:receipt.reportDigest??null,received:batch.received,rejected:batch.rejected.length,
    duplicateClaims:batch.records.length-map.size,uniqueKeys:new Set([...map.values()].map(r=>r.key)).size,
    reportedDates:[...new Set(dates)].sort(),claims:[...map.values()]};
}
export function reconcileSourceInventories(records,conflicts,inventories){
  const byKey=new Map(),conflictIds=new Set(conflicts.map(c=>c.id));
  for(const r of records){const rows=byKey.get(r.key)??[];rows.push(r);byKey.set(r.key,rows);}
  return Object.values(inventories??{}).filter(s=>SOURCE_PROFILES[s.profile]&&Array.isArray(s.claims)).map(source=>{
    const counts={matched:0,codeOnly:0,ambiguous:0,conflict:0,missing:0};
    for(const claim of source.claims){
      const sameKey=byKey.get(claim.key)??[];
      const sameScope=sameKey.filter(r=>!claim.series||r.series===claim.series);
      if(!sameScope.length){counts.missing++;continue;}
      const matched=sameScope.filter(r=>(!claim.securityId||r.securityId===claim.securityId)&&claim.isins.every(i=>r.isins.includes(i)));
      if(matched.length>1){counts.ambiguous++;continue;}
      if(!matched.length||conflictIds.has(matched[0].id)){counts.conflict++;continue;}
      if(!claim.isins.length)counts.codeOnly++;
      else counts.matched++;
    }
    const {claims,...metadata}=source;
    return {...metadata,eligible:claims.length,...counts};
  });
}
