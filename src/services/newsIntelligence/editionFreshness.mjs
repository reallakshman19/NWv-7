// Independent clocks: producer source acquisition, sealed publication intent,
// the committed edition actually served, and the reader's observation.
const valid=t=>Number.isFinite(t)&&t>0;
export function validEditionStatus(s){
 return s?.version===1&&valid(s.checkedAt)&&(s.attemptedAt==null||valid(s.attemptedAt)&&s.attemptedAt<=s.checkedAt)&&
  [s.nativeAcquiredAt,s.mainAcquiredAt,s.ledgerReferenceMs,s.manifestReferenceMs,s.decisionAt].every(t=>t==null||valid(t)&&t<=s.checkedAt)&&
  typeof s.acquisitionOutcome==='string'&&typeof s.projectionOutcome==='string'&&
  (s.manifestSha256===null||/^[a-f0-9]{64}$/u.test(s.manifestSha256));
}
// A receipt checked later is not necessarily from a newer production
// generation (parallel publishers and bundled fallbacks may finish out of order).
export function editionStatusClock(s){
 return Math.max(0,...[s?.nativeAcquiredAt,s?.mainAcquiredAt,s?.ledgerReferenceMs,s?.manifestReferenceMs].filter(valid));
}
export function compareEditionStatus(a,b){
 return editionStatusClock(a)-editionStatusClock(b)||
  (a?.manifestReferenceMs??0)-(b?.manifestReferenceMs??0)||
  (a?.decisionAt??0)-(b?.decisionAt??0)||
  (a?.checkedAt??0)-(b?.checkedAt??0);
}
// Acquisition deadlines come from the same configured recovery policy as
// the producers. Do not use a reader-retention tolerance for producer age.
export function sourceFreshnessMinutes(policy){
 const get=name=>policy?.producers?.find(p=>p.workflow===name)?.staleMinutes;
 return {native:get('insight_refresh.yml'),main:get('sections_snapshot_recovery.yml')};
}
export function classifyEditionFreshness({status,manifest,observedAt,cached,error,readerDigest,maxAgeHours,sourceMaxAgeMinutes}){
 if(!valid(observedAt)||!Number.isFinite(maxAgeHours)||maxAgeHours<=0)throw Error('Explicit freshness observation and policy required');
 const maxAge=maxAgeHours*3600000,old=t=>!valid(t)||t>observedAt||observedAt-t>maxAge;
 const healthy=validEditionStatus(status)&&status.checkedAt<=observedAt;
 const reference=manifest?.referenceMs,decision=manifest?.editionIntegrity?.decisionAt;
 const native=healthy?status.nativeAcquiredAt:null,main=healthy?status.mainAcquiredAt:null;
 const source=healthy?Math.max(native??0,main??0):null;
 const stage=(t,minutes)=>!valid(t)?'unknown':t>observedAt||observedAt-t>(Number.isFinite(minutes)&&minutes>0?minutes*60000:maxAge)?'stale':'current';
 const nativeAcquisition=stage(native,sourceMaxAgeMinutes?.native),mainAcquisition=stage(main,sourceMaxAgeMinutes?.main);
 const acquisition=!healthy?'unknown':status.acquisitionOutcome==='failure'||old(status.checkedAt)||
  nativeAcquisition==='stale'||mainAcquisition==='stale'?'stale':
  status.acquisitionOutcome==='success'&&nativeAcquisition==='current'&&mainAcquisition==='current'?'current':'unknown';
 const publication=!healthy?'unknown':status.projectionOutcome==='failure'||old(status.checkedAt)||old(status.decisionAt)||
  (valid(source)&&valid(status.manifestReferenceMs)&&source>status.manifestReferenceMs)||status.ledgerReferenceMs>status.manifestReferenceMs?'stale':
  status.projectionOutcome==='success'&&valid(status.manifestReferenceMs)&&status.manifestSha256?'current':'unknown';
 const sameEdition=healthy&&status.manifestReferenceMs===reference&&status.decisionAt===decision;
 const receiptMatch=sameEdition&&readerDigest?status.manifestSha256===readerDigest:null;
 const reader=!valid(reference)?'unavailable':error||cached||old(reference)||
  (healthy&&(status.manifestReferenceMs>reference||status.manifestReferenceMs===reference&&status.decisionAt>(decision??0)))||
  receiptMatch===false?'stale':sameEdition&&status.manifestSha256&&!readerDigest?'checking':
  receiptMatch!==true?'unknown':'current';
 return {acquisition,publication,reader,sourceReferenceMs:source||null,decisionAt:decision??null,observedAt,
  nativeAcquiredAt:native,mainAcquiredAt:main,nativeAcquisition,mainAcquisition,servedReferenceMs:reference??null,receiptMatch,
  statusCheckedAt:healthy?status.checkedAt:null};
}

// An independently configured HTTP origin may report its Git revision. This
// is transport metadata only; the existing status/body digest is checked
// separately. A future clock or a commit older than the seal is not credible.
export function reportedTransportCommit(headers,manifest,observedAt){
 const revision=headers?.get?.('X-NW-Publication-Commit'),raw=headers?.get?.('X-NW-Publication-Committed-At');
 const committedAt=raw&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/u.test(raw)?Date.parse(raw):NaN;
 const decision=manifest?.editionIntegrity?.decisionAt;
 if(!/^[a-f0-9]{40}$/u.test(revision??'')||!valid(decision)||!valid(committedAt)||committedAt+999<decision||committedAt>observedAt)return null;
 return {revision,committedAt,basis:'origin-reported-git-commit'};
}
