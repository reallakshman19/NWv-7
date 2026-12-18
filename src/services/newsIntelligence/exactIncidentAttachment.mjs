// Pure experimental projection. All identities, occurrence scopes, copy
// fingerprints and source versions must be verified upstream, as of the replay.
const token=x=>typeof x==='string'&&x.length>0&&x.trim()===x;
const observed=(t,cutoff)=>Number.isSafeInteger(t)&&t>0&&t<=cutoff;
const date=(d)=>{
 if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
 const t=new Date(d+'T00:00:00.000Z');return Number.isFinite(+t)&&t.toISOString().slice(0,10)===d;
};
const fields=['facilityId','unitId','occurrenceDate','incidentType'];
const scoped=r=>r&&fields.every(f=>token(r[f]))&&date(r.occurrenceDate);
const sameScope=(a,b)=>fields.every(f=>a[f]===b[f]);
function indexBy(rows,field){
 const result=new Map();
 for(const row of rows)if(token(row?.[field])){
  if(!result.has(row[field]))result.set(row[field],[]);
  result.get(row[field]).push(row);
 }
 return result;
}
function seedOriginPair(evidence,referenceMs){
 const eligible=(evidence??[]).filter(e=>token(e?.originId)&&token(e.copyId)&&
  ['reporting','official'].includes(e.kind)&&observed(e.observedAt,referenceMs));
 for(const [i,a] of eligible.entries())for(const b of eligible.slice(i+1))
  if(a.originId!==b.originId&&a.copyId!==b.copyId&&(a.kind==='reporting'||b.kind==='reporting'))return [a,b];
 return null;
}
export function projectExactIncidentAttachments({authority,claims,referenceMs}){
 if(!Array.isArray(authority)||!Array.isArray(claims)||!observed(referenceMs,referenceMs))throw Error('Invalid exact attachment inputs');
 const asOf=authority.filter(a=>a?.verified===true&&observed(a.verifiedAt,referenceMs));
 const byKey=indexBy(asOf,'occurrenceKey'),byId=indexBy(asOf,'incidentId'),byOfficial=indexBy(asOf,'officialOccurrenceId');
 const reports=indexBy(claims.filter(c=>c?.asOfStatus==='verified'&&observed(c.observedAt,referenceMs)),'reportId');
 const attachments=[],decisions=[];
 for(const claim of claims){
  const c=claim??{},key=c.occurrenceKey;
  const result=(reason)=>decisions.push({reportId:c.reportId??null,occurrenceKey:key??null,reason});
  if(c.asOfStatus!=='verified'||!observed(c.observedAt,referenceMs)){result('claim-not-verified-as-of');continue;}
  if(!token(c.reportId)||!token(key)||!token(c.sourceVersion)||!token(c.role)||!scoped(c)||
    (c.officialOccurrenceId!=null&&!token(c.officialOccurrenceId))){result('incomplete-scoped-claim');continue;}
  if((reports.get(c.reportId)?.length??0)!==1){result('ambiguous-report-claim');continue;}
  const matches=byKey.get(key)??[];
  if(!matches.length){result('unknown-occurrence-key');continue;}
  if(matches.length!==1){result('ambiguous-occurrence-key');continue;}
  const [a]=matches;
  if(!token(a.incidentId)||!scoped(a)||(a.officialOccurrenceId!=null&&!token(a.officialOccurrenceId))){result('incomplete-authority');continue;}
  if(byId.get(a.incidentId).length!==1){result('ambiguous-authority-id');continue;}
  const officialId=c.officialOccurrenceId??a.officialOccurrenceId;
  if(officialId&&(byOfficial.get(officialId)?.some(other=>other!==a)||
   (c.officialOccurrenceId&&c.officialOccurrenceId!==a.officialOccurrenceId))){
   result('conflicting-official-id');continue;
  }
  if(!sameScope(c,a)){result('scope-conflict');continue;}
  if(!Array.isArray(a.evidence)||!seedOriginPair(a.evidence,a.verifiedAt)){result('insufficient-independent-seed');continue;}
  // Existing authority remains untouched. Output is not authority evidence.
  attachments.push({kind:'exact-occurrence-attachment',reportId:c.reportId,incidentId:a.incidentId,occurrenceKey:key,
   role:c.role,sourceVersion:c.sourceVersion,observedAt:c.observedAt,authorityVote:false,mayBridge:false});
  result('attached');
 }
 return {attachments,decisions};
}

