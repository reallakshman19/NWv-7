// Explicit per-app publication setting. No repository identity is compiled into assets.
import {currentPublicationEdition,pinnedPublicationUrl} from './publicationEdition.js';
import {publicationPathFromUrl,extractPublicationClocks,associatePublicationValue} from './publicationClocks.js';
const KEY='nw_shared_publication_base';
import {SHARED_PUBLICATION_PATHS,isRegisteredPublicationPath} from './publicationPathRegistry.js';
export {SHARED_PUBLICATION_PATHS};
export function normalizeSharedPublicationBase(value){
 if(typeof value!=='string'||!value.trim())return '';
 try{const url=new URL(value.trim());
   if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return '';
   url.pathname=url.pathname.replace(/\/?$/,'/');return url.href;
 }catch{return '';}
}
function storageKey(){
 try{return KEY+':'+new URL(import.meta.env?.BASE_URL||'./',globalThis.location.href).pathname;}
 catch{return KEY;}
}
export function sharedPublicationBase(){
 try{const saved=globalThis.localStorage?.getItem(storageKey());
   if(saved!==null&&saved!==undefined)return normalizeSharedPublicationBase(saved);
 }catch{/* optional browser settings storage */}
 return normalizeSharedPublicationBase(import.meta.env?.VITE_SHARED_PUBLICATION_BASE_URL);
}
export function saveSharedPublicationBase(value){
 const normalized=normalizeSharedPublicationBase(value);
 if(value.trim()&&!normalized)throw Error('Enter a public HTTPS publication root without credentials, query or fragment.');
 globalThis.localStorage.setItem(storageKey(),normalized);
 return normalized;
}
export function sharedPublicationUrl(path,base=sharedPublicationBase()){
 const clean=String(path).replace(/^\/+/, '');
 if(!isRegisteredPublicationPath(clean))return null;
 const normalized=normalizeSharedPublicationBase(base);
 return normalized?(pinnedPublicationUrl(clean,normalized)||new URL(clean,normalized).href):null;
}
export function publicationTime(value){
 const n=typeof value==='number'?value:typeof value==='string'?Date.parse(value):NaN;
 return Number.isFinite(n)&&n>0?n:0;
}
// Capture the pin before the network request. A newer manifest arriving
// while bytes are in flight cannot erase or replace their commit provenance.
export function publicationCommitForUrl(url,base,edition){
 if(!base||!edition||typeof url!=='string')return null;
 return url.startsWith(new URL('edition/'+edition.revision+'/',base).href)?edition.committedAt:null;
}
export function recordPublicationDelivery(path,value,url,deliveredAt=Date.now(),editionCommittedAt){
 const base=sharedPublicationBase(),edition=currentPublicationEdition(base);
 const committed=editionCommittedAt===undefined?publicationCommitForUrl(url,base,edition):editionCommittedAt;
 associatePublicationValue(path,value,extractPublicationClocks(path,value,{editionCommittedAt:committed,deliveredAt}));
}
// Race independent transports, then compare validated producer clocks, never
// arrival order. Callers own schema/editorial eligibility and request budgets.
export async function newestPublication(urls,read,stamp,{signal,now=Date.now(),onCandidate,tieBreak=()=>0}={}){
 signal?.throwIfAborted();
 let best=null;
 const base=sharedPublicationBase(),edition=currentPublicationEdition(base);
 const results=await Promise.allSettled([...new Set(urls.filter(Boolean))].map(async url=>{
   const editionCommittedAt=publicationCommitForUrl(url,base,edition);
   const value=await read(url);
   const at=value?publicationTime(stamp(value)):0;
   const candidate=value&&at>0&&at<=now+300000?{value,at,url,editionCommittedAt,deliveredAt:Date.now()}:null;
   if(candidate&&!signal?.aborted&&(!best||candidate.at>best.at||candidate.at===best.at&&tieBreak(candidate.value,best.value)>0)){
     best=candidate;
     // A progressive display subscriber is not a transport dependency.
     try{onCandidate?.(candidate);}catch{/* preserve the validated publication */}
   }
   return candidate;
 }));
 signal?.throwIfAborted();
 const valid=results.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);
 valid.sort((a,b)=>b.at-a.at||tieBreak(b.value,a.value));
 const selected=valid[0];
 if(selected){
   const path=publicationPathFromUrl(selected.url);
   if(path)recordPublicationDelivery(path,selected.value,selected.url,selected.deliveredAt,selected.editionCommittedAt);
 }
 return selected||null;
}
