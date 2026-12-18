// An opt-in, private view for exact official intake. It has no ranked rows,
// cannot publish, and does not extend or seed the persistent registry.
import {projectExactIncidentAttachments} from '../../src/services/newsIntelligence/exactIncidentAttachment.mjs';

const scopeFields=['facilityId','unitId','occurrenceDate','incidentType'];
const claimFields=['sourceUrl','originId','sourceVersion','observedAt','role','sourceEvidence'];
const proofFields=['kind','originId','copyId','documentId','observedAt','sourceUrl','sourceVersion'];
const pick=(x,fields)=>Object.fromEntries(fields.filter(f=>x[f]!==undefined).map(f=>[f,structuredClone(x[f])]));

export function projectOfficialIntakePreview({authority=[],claims=[],referenceMs}){
 const {attachments,decisions}=projectExactIncidentAttachments({authority,claims,referenceMs});
 const qualifyingClaims=new Map(claims.filter(c=>c?.asOfStatus==='verified'&&Number.isSafeInteger(c.observedAt)&&c.observedAt<=referenceMs).map(c=>[c.reportId,c]));
 const qualifyingAuthority=new Map(authority.filter(a=>a?.verified===true&&Number.isSafeInteger(a.verifiedAt)&&a.verifiedAt<=referenceMs).map(a=>[a.incidentId,a]));
 const cards=new Map(),rejected=new Set();
 for(const rel of attachments){
  const seed=qualifyingAuthority.get(rel.incidentId), claim=qualifyingClaims.get(rel.reportId);
  if(!seed||!claim)throw Error('Exact attachment has no corresponding as-of inputs');
  const evidence=seed.evidence.filter(e=>e&&typeof e.originId==='string'&&e.originId&&e.originId.trim()===e.originId&&
    typeof e.copyId==='string'&&e.copyId&&e.copyId.trim()===e.copyId&&
    ['official','reporting'].includes(e.kind)&&Number.isSafeInteger(e.observedAt)&&e.observedAt>0&&e.observedAt<=seed.verifiedAt);
  const officialPair=evidence.some(a=>a.kind==='official'&&(
   seed.officialOccurrenceId||(!claim.officialOccurrenceId&&seed.authorityBasis==='scoped-official-document'&&
    /^pib:\d+$/u.test(a.documentId??'')&&a.sourceVersion&&a.sourceUrl)
  )&&evidence.some(b=>b.kind==='reporting'&&a.originId!==b.originId&&a.copyId!==b.copyId));
  if(!officialPair){rejected.add(rel.reportId);continue;}
  if(!cards.has(rel.occurrenceKey)){
   cards.set(rel.occurrenceKey,{kind:'unranked-official-intake-preview',incidentId:rel.incidentId,occurrenceKey:rel.occurrenceKey,
    ...pick(seed,scopeFields),...(seed.officialOccurrenceId?{officialOccurrenceId:seed.officialOccurrenceId}:{}),
    verifiedAt:seed.verifiedAt,authorityEvidence:evidence.map(e=>pick(e,proofFields)),attachments:[],authorityVote:false,mayBridge:false});
  }
  cards.get(rel.occurrenceKey).attachments.push({...pick(claim,claimFields),...rel});
 }
 return {mode:'private-unranked-official-intake-preview',referenceMs,cards:[...cards.values()],
  decisions:decisions.map(d=>d.reason==='attached'&&rejected.has(d.reportId)?{...d,reason:'missing-independent-official-seed'}:d),
  counts:{inputAuthority:authority.length,inputClaims:claims.length,cards:cards.size,attachments:attachments.length-rejected.size},
  rankedRowsChanged:false,published:false};
}

