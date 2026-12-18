// A combined ledger clock is not a publisher acquisition clock. Persist
// both exact input snapshots and check their independent identities on read.
import {createHash} from 'node:crypto';
const instant=t=>Number.isSafeInteger(t)&&t>0;
export function acquisitionReceipt(snapshot){
 return instant(snapshot?.fetchedAt)?{fetchedAt:snapshot.fetchedAt,sha256:createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')}:null;
}
export function nativeAcquisitionBasis(manifest,native,main){
 const n=acquisitionReceipt(native),m=acquisitionReceipt(main),ref=manifest?.referenceMs;
 if(!n||!instant(ref)||n.fetchedAt>ref||m&&m.fetchedAt>ref)return {sourceReferenceMs:null,mode:'unavailable',warning:'Source acquisition clock unavailable or ahead of ledger'};
 const persisted=manifest.sourceAcquisitions;
 if(persisted){
  const same=(a,b)=>a?.fetchedAt===b?.fetchedAt&&a?.sha256===b?.sha256;
  if(!same(persisted.native,n)||!same(persisted.main,m))return {sourceReferenceMs:null,mode:'unavailable',warning:'Source acquisition bytes differ from ledger inputs'};
  return {sourceReferenceMs:n.fetchedAt,mode:'bound',native:n,main:m,ledgerReferenceMs:ref};
 }
 // Older stored manifests have only a single combined clock. Do not infer
 // a different native acquisition from that clock; ordinary publication continues.
 if(ref!==n.fetchedAt)return {sourceReferenceMs:null,mode:'unavailable',warning:'Legacy ledger lacks separate native acquisition identity'};
 return {sourceReferenceMs:n.fetchedAt,mode:'legacy-clock',native:n,main:m,ledgerReferenceMs:ref};
}
