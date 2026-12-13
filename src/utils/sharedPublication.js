// Explicit per-app publication setting. No repository identity is compiled into assets.
import {currentPublicationEdition,pinnedPublicationUrl} from './publicationEdition.js';
import {publicationPathFromUrl,extractPublicationClocks,recordPublicationClocks} from './publicationClocks.js';
const KEY='nw_shared_publication_base';
const PATHS=new Set([
 'newsdata/sections_latest.json','newsdata/breaking_latest.json',
 'newsdata/insight_latest.json','newsdata/buzz_retained_latest.json',
 'data/weather_snapshot.json','data/up_ahead.json','data/retail_offers.json',
 'data/epaper_data.json','data/market_economy_news.json',
 'data/civic/muscat.json','data/civic/chennai.json',
 'data/travel-local-chennai.json','data/travel-local-trichy.json',
 'data/travel-local-muscat.json','data/travel-local-colombo.json'
]);
export const SHARED_PUBLICATION_PATHS=Object.freeze([...PATHS]);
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
 if(!PATHS.has(clean)&&!/^newsdata\/insight_story_first\/(?:manifest(?:\.previous)?|(?:detail|candidates)-[a-f0-9]{64})\.json$/.test(clean))return null;
 const normalized=normalizeSharedPublicationBase(base);
 return normalized?(pinnedPublicationUrl(clean,normalized)||new URL(clean,normalized).href):null;
}
export function publicationTime(value){
 const n=typeof value==='number'?value:typeof value==='string'?Date.parse(value):NaN;
 return Number.isFinite(n)&&n>0?n:0;
}
// Race independent transports, then compare validated producer clocks, never
// arrival order. Callers own schema/editorial eligibility and request budgets.
export async function newestPublication(urls,read,stamp,{signal,now=Date.now(),onCandidate}={}){
 signal?.throwIfAborted();
 let best=null;
 const results=await Promise.allSettled([...new Set(urls.filter(Boolean))].map(async url=>{
   const value=await read(url);
   const at=value?publicationTime(stamp(value)):0;
   const candidate=value&&at>0&&at<=now+300000?{value,at,url}:null;
   if(candidate&&!signal?.aborted&&(!best||candidate.at>best.at)){
     best=candidate;
     // A progressive display subscriber is not a transport dependency.
     try{onCandidate?.(candidate);}catch{/* preserve the validated publication */}
   }
   return candidate;
 }));
 signal?.throwIfAborted();
 const valid=results.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);
 valid.sort((a,b)=>b.at-a.at);
 const selected=valid[0];
 if(selected){
   const path=publicationPathFromUrl(selected.url),base=sharedPublicationBase(),edition=currentPublicationEdition(base);
   if(path){const pinned=edition&&base&&selected.url.startsWith(new URL('edition/'+edition.revision+'/',base).href);
     const clocks=extractPublicationClocks(path,selected.value,{editionCommittedAt:pinned?edition.committedAt:null,deliveredAt:Date.now()});
     recordPublicationClocks(path,clocks);
   }
 }
 return selected||null;
}
