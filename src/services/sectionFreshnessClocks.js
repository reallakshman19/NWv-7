import {sectionPublicationTime,isAuthorityStoryUsable} from '../adapters/sectionsSnapshotAuthority.js';
// Observation clocks have distinct meanings. Unknown evidence stays null.
// Git edition time is not the original article or collector timestamp.
const positive=v=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
export function sectionFreshnessClocks(snapshot,lane,now=Date.now()){
 const origin=snapshot?.sectionOrigins?.[lane];
 const transport=origin?.deliveryEvidence||snapshot?.deliveryEvidence;
 const sourcePublishedAt=Math.max(0,...(snapshot?.sections?.[lane]||[]).filter(row=>isAuthorityStoryUsable(row,lane,now)).map(row=>{
  const n=Number(row.publishedAt||row.pubDate||row.date);
  return Number.isFinite(n)&&n>0?(n<1e10?n*1000:n):0;
 }));
 return {sourcePublishedAt:positive(sourcePublishedAt),acquiredAt:positive(sectionPublicationTime(snapshot,lane)),
   editionCommittedAt:positive(transport?.editionCommittedAt),deliveredAt:positive(transport?.deliveredAt),uiAppliedAt:null};
}
