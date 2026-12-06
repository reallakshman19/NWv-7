// Numeric, bounded audit rows. Run-local ordinal identity for news; public
// Civic document/notice digests only. No titles, URLs, queries or free text.
export const DETAIL_CHUNK=12;
export const DETAIL_LIMITS=Object.freeze({detailed:120,full:480});
const kinds=['top-candidate','top-build','insight-parent','insight-exclusion','civic-document'];
const dispositions=new Set(['REJECTED_BY_ADMISSION','ELIGIBLE_NOT_SELECTED','RANKED_NOT_DISPLAYED','DISPLAYED','INVALID_INPUT','COLLAPSED_AS_DUPLICATE','PROMOTED_TO_CANDIDATE','SELECTED','NOT_SELECTED','EXCLUDED','RECOGNIZED','SUPPRESSED','RETIRED','MERGED','REJECTED','NOT_PUBLISHED','UNKNOWN']);
const values=['rawScore','normalizedScore','penalty','threshold','authoritativeRank','selectedRank','displayedRank','sourceRowIndex','representativeOrdinal','baseScore','postTreeScore','childCount','angleCount','sourceCount','clusterCount','weakTree','frontierSelected','outputCount','visibleCount','duplicateCount'];
const factors=['freshness','publicInterest','consensus','breakingLive','sourceQuality','locationRelevance','impactScore','persistenceScore','sourceDiversityScore','noveltyScore','freshnessScore','crossSnapshotMomentum','editorialClarityScore','regionBoost','timelineCompletenessScore','evolutionDiversityScore','informationDeltaScore','wirePenaltyScore','angleBonus','strongAngleBonus','childDepthBonus','sourceDiversityBonus','snapshotBonus','recoveryBonus','singleAnglePenalty','weakTreePenalty','thinChildPenalty'];
const reason=/^[A-Za-z0-9_-]{1,80}$/;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const digest=x=>typeof x==='string'&&/^(?:[a-f0-9]{24,64}|civic-[a-f0-9]{24})$/.test(x)?x:null;
const int=x=>Number.isSafeInteger(x)&&x>=0?x:null;
function numbers(obj,keys){const out={};for(const k of keys)if(finite(obj?.[k]))out[k]=obj[k];return out;}
export function normalizeDetail(raw){
 if(!raw||!kinds.includes(raw.kind)||!Array.isArray(raw.rows))return null;
 const rows=[];
 for(const row of raw.rows.slice(0,DETAIL_CHUNK)){
   if(!row||typeof row!=='object')continue;
   rows.push({ordinal:int(row.ordinal),recordDigest:raw.kind==='civic-document'?digest(row.recordDigest):null,
     phase:raw.kind==='civic-document'&&['join','enrichment','recognition','merge'].includes(row.phase)?row.phase:null,
     disposition:dispositions.has(row.disposition)?row.disposition:'UNKNOWN',
     reasons:Array.isArray(row.reasons)?[...new Set(row.reasons.filter(x=>typeof x==='string'&&reason.test(x)).slice(0,12))]:[],
     values:numbers(row.values,values),contributions:numbers(row.contributions,factors),weights:numbers(row.weights,factors),
     outputDigests:raw.kind==='civic-document'&&Array.isArray(row.outputDigests)?row.outputDigests.slice(0,16).map(digest).filter(Boolean):[]});
 }
 return {kind:raw.kind,offset:int(raw.offset)??0,total:int(raw.total),captured:int(raw.captured),rows};
}
