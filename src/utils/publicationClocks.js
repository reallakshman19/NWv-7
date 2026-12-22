// Actual producer schema fields. Unknown source or UI clocks remain null;
// a retrieval or commit timestamp is never treated as article publication.
const travel=['chennai','trichy','muscat','colombo'].map(city=>'data/travel-local-'+city+'.json');
export const publicationClockFields=Object.freeze({
 'newsdata/sections_latest.json':'fetchedAt','newsdata/breaking_latest.json':'fetchedAt',
 'newsdata/insight_latest.json':'fetchedAt','newsdata/buzz_retained_latest.json':'generatedAt','newsdata/hub_retained_latest.json':'generatedAt',
 'data/weather_snapshot.json':'fetchedAt','data/up_ahead.json':'fetchedAt',
 'data/retail_offers.json':'fetchedAt','data/epaper_data.json':'lastUpdated',
 'data/market_economy_news.json':'checkedAt','data/civic/muscat.json':'fetchedAt','data/civic/chennai.json':'fetchedAt',
 ...Object.fromEntries(travel.map(path=>[path,'generatedAt'])),
 'newsdata/insight_story_first/manifest.json':'referenceMs'
});
const entries=Object.keys(publicationClockFields);
export function publicationPathFromUrl(url){
 try{const path=new URL(url,'https://relative.invalid/').pathname;return entries.find(p=>path.endsWith('/'+p))||null;}catch{return null;}
}
function stamp(value,now){
 const n=typeof value==='number'?value:typeof value==='string'&&value.trim()?Date.parse(value):NaN;
 return Number.isFinite(n)&&n>0&&n<=now+300000?n:null;
}
export function extractPublicationClocks(path,value,{editionCommittedAt=null,deliveredAt=null,now=Date.now()}={}){
 if(!Object.hasOwn(publicationClockFields,path)||!value||typeof value!=='object')return null;
 const rows=path==='newsdata/sections_latest.json'?Object.values(value.sections||{}).flat():value.breaking||value.stories||value.items||[];
 const times=Array.isArray(rows)?rows.map(row=>stamp(row?.publishedAt??row?.publishedOn,now)).filter(Boolean):[];
 return {sourcePublishedAt:times.length?Math.max(...times):null,acquiredAt:stamp(value[publicationClockFields[path]],now),
  editionCommittedAt:stamp(editionCommittedAt,now),deliveredAt:stamp(deliveredAt,now),uiAppliedAt:null};
}
// Session only. Do not persist raw data or emit events for every fetched file.
const observations=new Map();
let valueReceipts=new WeakMap();
export function recordPublicationClocks(path,clocks){
 if(!clocks?.acquiredAt)return;
 const prior=observations.get(path);
 if(!prior||clocks.acquiredAt>=prior.acquiredAt)observations.set(path,clocks);
}
export function readPublicationClocks(path){return observations.get(path)||null;}
export function associatePublicationValue(path,value,clocks){
 if(!value||typeof value!=='object'||!clocks?.acquiredAt)return;
 const existing=valueReceipts.get(value);
 // Re-observing the exact same object in a consumer must not reset first
 // application evidence. New objects are independent deliveries.
 if(existing?.path===path&&existing.clocks.acquiredAt===clocks.acquiredAt)return;
 recordPublicationClocks(path,clocks);valueReceipts.set(value,{path,clocks});
}
export function markPublicationValueApplied(value,now=Date.now()){
 if(!value||typeof value!=='object')return false;
 const receipt=valueReceipts.get(value);if(!receipt||observations.get(receipt.path)!==receipt.clocks||!receipt.clocks.deliveredAt||now<receipt.clocks.deliveredAt)return false;
 // The first actual application is evidence; repeated effects must not move it.
 if(receipt.clocks.uiAppliedAt!=null)return true;
 const applied={...receipt.clocks,uiAppliedAt:now};observations.set(receipt.path,applied);valueReceipts.set(value,{path:receipt.path,clocks:applied});return true;
}
export function clearPublicationClocks(){observations.clear();valueReceipts=new WeakMap();}
