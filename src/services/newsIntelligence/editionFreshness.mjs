// Independent clocks: producer source acquisition, sealed publication intent,
// the committed edition actually served, and the reader's observation.
const valid=t=>Number.isFinite(t)&&t>0;
export function validEditionStatus(s){
 return s?.version===1&&valid(s.checkedAt)&&(s.attemptedAt==null||valid(s.attemptedAt)&&s.attemptedAt<=s.checkedAt)&&
  [s.nativeAcquiredAt,s.mainAcquiredAt,s.ledgerReferenceMs,s.manifestReferenceMs,s.decisionAt].every(t=>t==null||valid(t)&&t<=s.checkedAt)&&
  typeof s.acquisitionOutcome==='string'&&typeof s.projectionOutcome==='string'&&
  (s.manifestSha256===null||/^[a-f0-9]{64}$/u.test(s.manifestSha256));
}
export function classifyEditionFreshness({status,manifest,observedAt,cached,error,readerDigest,maxAgeHours}){
 if(!valid(observedAt)||!Number.isFinite(maxAgeHours)||maxAgeHours<=0)throw Error('Explicit freshness observation and policy required');
 const maxAge=maxAgeHours*3600000,old=t=>!valid(t)||t>observedAt||observedAt-t>maxAge;
 const healthy=validEditionStatus(status)&&status.checkedAt<=observedAt;
 const reference=manifest?.referenceMs,decision=manifest?.editionIntegrity?.decisionAt;
 const native=healthy?status.nativeAcquiredAt:null,main=healthy?status.mainAcquiredAt:null;
 const source=healthy?Math.max(native??0,main??0):null;
 const stage=t=>!valid(t)?'unknown':old(t)?'stale':'current';
 const nativeAcquisition=stage(native),mainAcquisition=stage(main);
 const acquisition=!healthy?'unknown':status.acquisitionOutcome==='failure'||old(status.checkedAt)||
  nativeAcquisition==='stale'||mainAcquisition==='stale'?'stale':
  status.acquisitionOutcome==='success'&&nativeAcquisition==='current'&&mainAcquisition==='current'?'current':'unknown';
 const publication=!healthy?'unknown':status.projectionOutcome==='failure'||old(status.checkedAt)||old(status.decisionAt)||
  status.ledgerReferenceMs>status.manifestReferenceMs?'stale':
  status.projectionOutcome==='success'&&valid(status.manifestReferenceMs)&&status.manifestSha256?'current':'unknown';
 const sameEdition=healthy&&status.manifestReferenceMs===reference&&status.decisionAt===decision;
 const receiptMatch=sameEdition&&readerDigest?status.manifestSha256===readerDigest:null;
 const reader=!valid(reference)?'unavailable':error||cached||old(reference)||
  (healthy&&(status.manifestReferenceMs>reference||status.manifestReferenceMs===reference&&status.decisionAt>(decision??0)))||
  receiptMatch===false?'stale':sameEdition&&status.manifestSha256&&!readerDigest?'checking':
  healthy&&valid(decision)&&receiptMatch!==true?'unknown':'current';
 return {acquisition,publication,reader,sourceReferenceMs:source||null,decisionAt:decision??null,observedAt,
  nativeAcquiredAt:native,mainAcquiredAt:main,nativeAcquisition,mainAcquisition,servedReferenceMs:reference??null,receiptMatch,
  statusCheckedAt:healthy?status.checkedAt:null};
}
