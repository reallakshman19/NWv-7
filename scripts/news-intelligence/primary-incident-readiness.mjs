// Shadow audit only. An authority can verify that an incident exists; it
// cannot assign a headline, locality, or legacy group to that incident.
import {parentIncidentMentions} from '../../src/services/newsIntelligence/parentIncident.mjs';

const hour=3600000;
const idOf=scope=>JSON.stringify([scope.key,scope.unit,scope.occurrenceDate]);
const validClock=value=>Number.isSafeInteger(value)&&value>0;
const bodyOnly=(text,url,policy)=>parentIncidentMentions({url,summary:text},policy);
const explicit=s=>s.binding==='explicit-facility'&&s.unit;
const digest=/^[a-f0-9]{64}$/u;

function receiptIsEligible(receipt,referenceMs){
 return receipt?.sourceId&&receipt.artifactSha256?.match?.(digest)&&
   validClock(receipt.publishedAt)&&validClock(receipt.observedAt)&&
   receipt.publishedAt<=receipt.observedAt&&receipt.observedAt<=referenceMs&&
   Array.isArray(receipt.spans)&&receipt.spans.length>0&&receipt.spans.length<=8&&
   receipt.spans.every(span=>typeof span==='string'&&span.length>0&&span.length<=500);
}

export function auditPrimaryIncidentReadiness({receipts,reports,referenceMs,rankingMs=referenceMs,policy,approvedAuthorityOrigins}){
 if(!validClock(referenceMs)||!validClock(rankingMs)||rankingMs>referenceMs||
    !Array.isArray(receipts)||!Array.isArray(reports)||
    !Array.isArray(approvedAuthorityOrigins)||!Array.isArray(policy?.nonPlaceWords))throw new Error('Invalid shadow audit input');
 const admitted=new Map(),rejected=[];
 const idCounts=new Map(),reportCounts=new Map();
 for(const r of receipts)idCounts.set(r?.sourceId,(idCounts.get(r?.sourceId)??0)+1);
 for(const r of reports)reportCounts.set(r?.url,(reportCounts.get(r?.url)??0)+1);
 for(const receipt of receipts){
  let origin;
  try {const url=new URL(receipt.url);if(url.protocol==='https:'&&!url.username&&!url.password)origin=url.origin;} catch { /* fail closed */ }
  const reject=reason=>rejected.push({sourceId:receipt?.sourceId??null,reason});
  if(!origin||!approvedAuthorityOrigins.includes(origin)){reject('authority-not-approved');continue;}
  if(idCounts.get(receipt?.sourceId)!==1||!receiptIsEligible(receipt,referenceMs)){reject('unverified-or-out-of-time');continue;}
  const scopes=receipt.spans.flatMap(span=>bodyOnly(span,receipt.url,policy));
  const full=scopes.filter(s=>explicit(s)&&s.occurrenceDate);
  const variants=new Set(full.map(idOf));
  if(variants.size!==1){reject(variants.size?'ambiguous-incident':'no-dated-unit');continue;}
  const [scope]=full;
  const occurred=Date.parse(scope.occurrenceDate+'T00:00:00Z');
  if(occurred>receipt.publishedAt||
     scopes.some(s=>s.key!==scope.key||s.unit&&s.unit!==scope.unit||
       s.occurrenceDate&&s.occurrenceDate!==scope.occurrenceDate)){
   reject('conflicting-incident');continue;
  }
  const key=idOf(scope);
  // Copies from one authority are custody, not extra votes.
  const item=admitted.get(key)||{key,scope,sources:[]};
  item.sources.push({sourceId:receipt.sourceId,url:receipt.url,publishedAt:receipt.publishedAt,observedAt:receipt.observedAt,artifactSha256:receipt.artifactSha256});
  admitted.set(key,item);
 }
 const rows=reports.map(r=>{
  const row={url:r?.url??null,group:r?.issueGroup??null};
  const hold=reason=>({...row,reason});
  if(typeof r?.url!=='string'||!r.url||reportCounts.get(r.url)!==1||
     !validClock(r.publishedAt)||!validClock(r.firstObservedAt)||
     r.publishedAt>r.firstObservedAt||r.firstObservedAt>rankingMs||
     !Array.isArray(r.statements)||r.statements.some(x=>typeof x!=='string'||x.length>500))
   return hold('unverified-report');
  const spans=r.statements.flatMap(s=>bodyOnly(s,r.url,policy));
  const candidates=[...admitted.values()].filter(({scope})=>{
   const start=Date.parse(scope.occurrenceDate+'T00:00:00Z');
   return r.publishedAt>=start&&r.publishedAt<=start+7*24*hour&&
      spans.some(s=>explicit(s)&&s.key===scope.key&&s.unit===scope.unit);
  });
  if(candidates.length!==1)return hold(candidates.length?'ambiguous-occurrence':'no-report-specific-unit');
  const [{scope,key}]=candidates;
  if(spans.some(s=>s.key!==scope.key||s.unit&&s.unit!==scope.unit||
     s.occurrenceDate&&s.occurrenceDate!==scope.occurrenceDate))return hold('conflicting-report-scope');
  // This is analyst-facing readiness only, not authority to merge.
  return {...row,reason:'corroborated-unit',incidentKey:key};
 });
 return {referenceMs,rankingMs,mode:'shadow-readiness-only',
  authority:[...admitted.values()].map(({key,sources})=>({incidentKey:key,sources})),
  rejected,rows};
}
