import {sharedPublicationUrl,recordPublicationDelivery,sharedPublicationBase,publicationCommitForUrl} from '../utils/sharedPublication.js';
import { checkedStoreOffers } from './checkedStoreOffers.js';
import {publicationFingerprint,currentPublicationEdition} from '../utils/publicationEdition.js';
import { beginOperation, recordObservation } from '../data/diagnosticsStore.js';
import { setScopeLabel } from '../data/observability/scopeLabels.js';
import { retailEvidence } from '../data/observability/retailEvidence.js';
import { publicationUrls } from '../utils/publicationUrls.js';
import { servesPlaces } from './upAheadLocation.js';
import policy from '../config/retailOfferSources.json';
import { validateRetailOffer, retailProductKey, validateRetailFlyer, retailFlyerKey, validateStoreOffer, uniqueStoreOffers, validateAirlineOffer } from '../utils/retailOfferContract.js';

const CACHE_KEY='nw_retail_offers_v1';
const CACHE_TTL=10*60000;
let memory=null;
let pending=null,pendingVersion='',loadedVersion='';
let lastRequestAt=0;

export function validateRetailSnapshot(raw,now=Date.now()){
  if(raw?.schemaVersion!==1||!Number.isFinite(raw.fetchedAt)||raw.fetchedAt<=0||raw.fetchedAt>now+300000||!Array.isArray(raw.items)||raw.items.length>140)throw Error('Offer update is invalid');
  const products=new Map();const ids=new Map();
  for(const row of raw.items){
    const source=policy.sources.find(source=>source.id===row?.retailerId);
    const item=validateRetailOffer(row,source,now,policy.freshHours);
    if(!item)continue;
    const key=retailProductKey(item);
    if(ids.has(item.id)&&ids.get(item.id)!==key)continue;
    ids.set(item.id,key);
    const existing=products.get(key);
    if(!existing||item.checkedAt>existing.checkedAt)products.set(key,item);
  }
  if(raw.flyers!==undefined&&(!Array.isArray(raw.flyers)||raw.flyers.length>16))throw Error('Flyer update is invalid');
  const campaigns=new Map();
  for(const row of raw.flyers||[]){
    const source=policy.sources.find(source=>source.id===row?.retailerId);
    const flyer=validateRetailFlyer(row,source,now,policy.freshHours);if(!flyer)continue;
    const key=retailFlyerKey(flyer,source);const existing=campaigns.get(key);
    if(!existing||flyer.checkedAt>existing.checkedAt)campaigns.set(key,flyer);
  }
  const counts=new Map();
  const flyers=[...campaigns.values()].filter(row=>{const count=counts.get(row.retailerId)||0;if(count>=policy.maxFlyersPerRetailer)return false;counts.set(row.retailerId,count+1);return true;});
  // Older snapshots have no store offers.
  if(raw.storeOffers!==undefined&&(!Array.isArray(raw.storeOffers)||raw.storeOffers.length>policy.maxOffersPerStoreList*policy.storeLists.length))throw Error('Store offer update is invalid');
  const storeOffers=uniqueStoreOffers((raw.storeOffers||[]).map(row=>validateStoreOffer(row,policy.storeLists.find(list=>list.id===row?.retailerId),now,policy.freshHours)).filter(Boolean));
  // Older snapshots have no airline offers either.
  if(raw.airlineOffers!==undefined&&(!Array.isArray(raw.airlineOffers)||raw.airlineOffers.length>policy.maxOffersPerAirline*policy.airlineSources.length))throw Error('Airline offer update is invalid');
  const airlineOffers=[...new Map((raw.airlineOffers||[]).map(row=>validateAirlineOffer(row,policy.airlineSources.find(source=>source.id===row?.airline),now,policy.freshHours)).filter(Boolean).map(row=>[row.url,row])).values()];
  return{schemaVersion:1,fetchedAt:raw.fetchedAt,items:[...products.values()],flyers,storeOffers,airlineOffers,retailers:raw.retailers||{},contentHash:String(raw.contentHash||'')};
}

const NO_OFFERS={items:[],flyers:[],storeOffers:[]};

/** Offers read by hand come with the app, so they show without the offers file, or with one that cannot be used. */
export function selectRetailOffers(snapshot,{locations=['Chennai','Muscat'],channel='online',retailerId='all',now=Date.now()}={}){
  let data=NO_OFFERS;
  if(snapshot)try{data=validateRetailSnapshot(snapshot,now);}catch{/* only the offers read by hand are left */}
  return [...data.items,...data.flyers,...data.storeOffers,...checkedStoreOffers(now)].filter(row=>row.channel===channel&&(retailerId==='all'||row.retailerId===retailerId)
    &&servesPlaces(row.cities,locations))
    .sort((a,b)=>b.checkedAt-a.checkedAt||(a.kind==='store'&&b.kind==='store'?a.validUntil-b.validUntil:0)||a.id.localeCompare(b.id));
}

export function formatRetailPrice(amount,currency){
  return new Intl.NumberFormat(currency==='INR'?'en-IN':'en-OM',{style:'currency',currency,
    minimumFractionDigits:currency==='OMR'?3:0,maximumFractionDigits:currency==='OMR'?3:2}).format(amount);
}

function readCache(){
  try{if(memory)return validateRetailSnapshot(memory);}catch{memory=null;}
  try{const raw=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');if(raw)memory=validateRetailSnapshot(raw);}catch{/* damaged or expired cached rows are not promoted */}
  return memory;
}

export async function loadRetailOffers({force=false}={}){
  const version=publicationFingerprint(['data/retail_offers.json']);
  if(pending){if(pendingVersion===version)return pending;await pending;return loadRetailOffers({force:true});}
  const cached=readCache();
  if(!force&&cached&&loadedVersion===version&&Date.now()-lastRequestAt<CACHE_TTL)return{snapshot:validateRetailSnapshot(cached),error:null,fromCache:true};
  pendingVersion=version;pending=(async()=>{
    const finish=beginOperation({moduleId:'offers',operation:'snapshot-delivery',stage:'acquisition'});
    try{
      const urls=publicationUrls('data/retail_offers.json');
      let lastError,selected=null,selectedUrl=null,selectedCommit=null,selectedDelivered=null;
      const base=sharedPublicationBase(),edition=currentPublicationEdition(base);
      const shared=sharedPublicationUrl('data/retail_offers.json');
      for(const url of urls){
      try{
      const response=await fetch(url,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error('Retailer update is unavailable');
      if(Number(response.headers?.get('content-length'))>500000)throw Error('Retailer update is too large');
      const text=await response.text();if(text.length>500000)throw Error('Retailer update is too large');
      const snapshot=validateRetailSnapshot(JSON.parse(text));
      if(cached&&snapshot.fetchedAt<cached.fetchedAt)throw Error('An older retailer update was received');
      if(!selected||snapshot.fetchedAt>selected.fetchedAt){selected=snapshot;selectedUrl=url;selectedCommit=publicationCommitForUrl(url,base,edition);selectedDelivered=Date.now();}
      if(!shared)break;
      }catch(error){lastError=error;}
      }
      if(!selected)throw lastError || Error('Retailer update is unavailable');
      const snapshot=selected;
      memory=snapshot;lastRequestAt=Date.now();loadedVersion=version;
      recordPublicationDelivery('data/retail_offers.json',snapshot,selectedUrl,selectedDelivered,selectedCommit);
      try{localStorage.setItem(CACHE_KEY,JSON.stringify(snapshot));}catch{/* prices remain usable without storage */}
      // Observe actual validated delivery once at the coalesced loader owner.
      finish({outcome:'success',usable:true,coverage:'full',delivery:shared&&selectedUrl!==shared?'fallback':'primary',metrics:{outputCount:snapshot.items.length+snapshot.flyers.length+snapshot.storeOffers.length}});
      try{for(const source of policy.sources)for(const channel of source.channels)setScopeLabel('offers',source.id+':'+channel,source.name+' · '+channel);const evidence=retailEvidence(snapshot,policy);for(const row of [...evidence.channels,evidence.aggregate])recordObservation({...row,traceId:finish.traceId,runId:finish.runId,parentSpanId:finish.spanId});}catch{/* advisory */}
      return{snapshot,error:null,fromCache:false};
    }catch(error){
      let snapshot=null;try{if(cached)snapshot=validateRetailSnapshot(cached);}catch{/* no usable last good update */}
      const retained=(snapshot?.items.length||0)+(snapshot?.flyers.length||0)+(snapshot?.storeOffers.length||0);
      finish({outcome:retained?'partial':'failed',usable:retained>0,coverage:'unknown',delivery:retained?'retained':'unknown',reasonCodes:['FEED-01'],metrics:{outputCount:retained}});
      return{snapshot,error:error.message||'Retailer update is unavailable',fromCache:Boolean(snapshot)};
    }finally{pending=null;}
  })();
  return pending;
}

export function retailOfferPlannerItem(row){
  const {expiresAt:priceFreshUntil,...offer}=row;
  if(row.kind==='flyer')return {...offer,priceFreshUntil,category:'shopping',type:'offer',eventDateKey:null,datePrecision:'unknown',dateConfidence:'unknown',
    link:row.url,source:`${row.retailer} · ClicOffer flyer`,sourceMode:'snapshot',location:row.city,observedAt:row.checkedAt,
    expiryAt:row.validUntil,eventEndPrecision:'day',offerChannel:'offline',offerMarket:row.market,isOffer:true,
    description:`${row.description} Listed stores: ${row.storeScope}. Source-reported end: ${row.endDateKey} (Muscat). Check branch terms in the flyer.`};
  if(row.kind=== 'store')return {...offer,title:`${row.shop}: ${row.title}`,priceFreshUntil,category:'shopping',type:'offer',eventDateKey:null,datePrecision:'unknown',dateConfidence:'unknown',
    link:row.url,source:row.retailer,sourceMode:'snapshot',location:`${row.retailer}, ${row.city}`,observedAt:row.checkedAt,
    expiryAt:row.validUntil,eventEndPrecision:'day',offerChannel:'offline',offerMarket:row.market,isOffer:true,
    description:`${row.title}. At ${row.shop}, ${row.retailer}, until ${row.endDateKey}. Check the terms in the shop.`};
  return {...offer,priceFreshUntil,category:'shopping',type:'offer',eventDateKey:null,datePrecision:'unknown',dateConfidence:'unknown',
    link:row.url,source:row.retailer,sourceMode:'snapshot',location:row.cities?.join(' / ')||'',observedAt:row.checkedAt,
    expiryAt:row.validUntil||null,offerChannel:row.channel,offerMarket:row.market,isOffer:true,
    description:`Observed price ${formatRetailPrice(row.price,row.currency)} on ${new Date(row.checkedAt).toLocaleDateString()}. ${row.validUntil?'Advertised offer end: '+new Date(row.validUntil).toLocaleString()+'.':'The retailer has not advertised an end date.'}`};
}
