// Count evidence categories, not independent journalism. The same source
// URL may appear under multiple claims; its origin must not be counted twice.
export function summarizeInsightOrigins(sources){
 const records=new Map();
 for(const row of sources||[]){
  if(!row?.url)continue;
  const old=records.get(row.url);
  if(!old||(!old.originEvidence?.agency&&row.originEvidence?.agency))records.set(row.url,row);
 }
 const credits=new Set(),estimates=new Set();let unverified=0,relays=0;
 for(const row of records.values()){
  const credit=row.originEvidence;
  if(credit?.relay)relays++;
  if(credit?.agency)credits.add(credit.agency);
  else if(row.reportingOrigin&&!credit?.relay)estimates.add(row.reportingOrigin);
  else unverified++;
 }
 return {creditedAgencies:[...credits].sort(),publisherEstimates:[...estimates].sort(),unverifiedReports:unverified,relayReports:relays,reportCount:records.size};
}
