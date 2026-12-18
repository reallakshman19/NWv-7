// The first dated Main admission survives rolling archive expiration. It is
// a producer-only compact provenance ledger, not another ranking policy.
const valid=t=>Number.isSafeInteger(t)&&t>0;
export function reconcileAdmissionLedger({prior,rankLedger,decisionAt,candidateLimit}){
 if(!valid(decisionAt)||!Number.isInteger(candidateLimit)||candidateLimit<1)throw Error('Explicit admission cutoff required');
 const rows=new Map();
 if(prior?.version===1&&valid(prior.referenceMs)&&prior.referenceMs<=decisionAt){
  for(const a of prior.entries??[]){
   if(typeof a?.url!=='string'||!a.url||!valid(a.firstRankedAt)||!valid(a.sourcePublishedAt)||
    a.sourcePublishedAt>a.firstRankedAt||a.firstRankedAt>decisionAt||!Number.isInteger(a.rank)||a.rank<1||a.rank>candidateLimit||
    typeof a.sourceSnapshotHash!=='string'||!a.sourceSnapshotHash||a.provenance!=='snapshot-reference')continue;
   if(rows.has(a.url))throw Error('Duplicate persistent admission URL');
   rows.set(a.url,a);
  }
 }
 for(const edition of rankLedger??[]){
  if(!valid(edition.rankedAt)||edition.rankedAt>decisionAt||edition.provenance!=='snapshot-reference'||
    typeof edition.sourceSnapshotHash!=='string'||!edition.sourceSnapshotHash)continue;
  for(const r of edition.rows??[]){
   const source=r.source?.publishedAt;
   if(typeof r.url!=='string'||!r.url||!valid(source)||source>edition.rankedAt||
     !Number.isInteger(r.rank)||r.rank<1||r.rank>candidateLimit)continue;
   const old=rows.get(r.url);
   const witness={url:r.url,firstRankedAt:edition.rankedAt,sourcePublishedAt:source,rank:r.rank,
    sourceSnapshotHash:edition.sourceSnapshotHash,provenance:edition.provenance};
   const earliest=!old||witness.firstRankedAt<old.firstRankedAt?witness:old;
   rows.set(r.url,{...earliest,sourcePublishedAt:Math.min(source,old?.sourcePublishedAt??source)});
  }
 }
 const entries=[...rows.values()].sort((a,b)=>a.url.localeCompare(b.url));
 return {version:1,referenceMs:decisionAt,entries};
}
export function admissionIndex(ledger){return new Map((ledger?.entries??[]).map(a=>[a.url,a]));}
