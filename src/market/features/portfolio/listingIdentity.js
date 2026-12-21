import {parsePortfolioInstrumentKey} from '../../contracts/instrumentIdentity.js';
const isinPattern=/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
// A directory row is metadata, not price evidence. Preserve available fields;
// an incomplete directory identity must not qualify as an exact equity listing.
export function normalizeListingIdentity(value,key){
  if(value==null)return null;
  const parsed=parsePortfolioInstrumentKey(key);
  if(!parsed||value.key!==key||typeof value.id!=='string'||!value.id||value.id.length>160||
      !Array.isArray(value.isins)||value.isins.some(i=>typeof i!=='string'||!isinPattern.test(i)))throw new Error('Invalid or mismatched listing identity');
  const isins=[...new Set(value.isins)].sort();
  const series=value.series??null,securityId=value.securityId??null;
  if(series!==null&&!/^[A-Z0-9-]{1,12}$/.test(series)||securityId!==null&&!/^\d+$/.test(securityId))
    throw new Error('Invalid listing series/security ID');
  if(parsed.type==='FUND'&&(series!==null||securityId!==null)||parsed.exchange==='BSE'&&securityId!==null&&securityId!==parsed.symbol)
    throw new Error('Identity does not match selected venue/scheme/security');
  const identity={key,id:value.id,series,securityId,isin:isins.length===1?isins[0]:null,isins};
  for(const role of ['primaryIsin','reinvestmentIsin'])if(value[role]!=null){
    if(parsed.type!=='FUND'||!isins.includes(value[role]))throw new Error('Invalid fund ISIN role');
    identity[role]=value[role];
  }
  return identity;
}
export function listingFromCatalogue(row){
  return normalizeListingIdentity({key:row.key,id:row.id,series:row.series??null,securityId:row.securityId??null,isins:row.isins??[],
    primaryIsin:row.payoutOrGrowthIsin??row.growthIsin,reinvestmentIsin:row.reinvestmentIsin},row.key);
}
export function exactListingIdentity(value){
  if(!value)return false;
  const parsed=parsePortfolioInstrumentKey(value.key);
  return parsed?.type==='FUND'?value.isins.length>0:!!(value.series&&value.securityId&&value.isins.length===1);
}
export function listingFingerprint(value){
  return value?JSON.stringify([value.key,value.series,value.securityId,value.isins]):null;
}
export function holdingIdentity(transactions,key,date){
  const target=parsePortfolioPositionKey(key);
  if(!target)return {identity:null,reason:'Invalid holding identity'};
  const trades=target.identity?tradesForPosition(transactions,key,date):transactions.filter(t=>t.instrumentKey===key&&(!date||t.date<=date));
  if(!trades.length)return {identity:null,reason:'No holding records for selected date'};
  const identities=trades.map(t=>normalizeListingIdentity(t.listingIdentity,target.base));
  const qualified=identities.filter(Boolean),fingerprints=new Set(qualified.map(listingFingerprint));
  if(fingerprints.size>1)return {identity:null,reason:'Conflicting listing identities; reconcile individual trades'};
  if(identities.some(i=>!exactListingIdentity(i)))return {identity:null,reason:'Select a complete exact listing for every trade before applying a local source mark'};
  const identity={...identities[0]};
  for(const role of ['primaryIsin','reinvestmentIsin']){
    const known=[...new Set(identities.map(i=>i[role]).filter(Boolean))];
    if(known.length>1)return {identity:null,reason:'Conflicting fund ISIN roles; reconcile individual trades'};
    if(known.length)identity[role]=known[0];
  }
  return {identity,reason:null};
}

// Base instrument codes remain the external navigation and trade contract.
// Qualified holdings and their marks use a separate, reversible stable key;
// a code-only trade never silently consumes a qualified listing's units.
export function portfolioPositionKey(trade){
  const key=trade.instrumentKey;
  const value=normalizeListingIdentity(trade.listingIdentity,key);
  return exactListingIdentity(value)?key+'#'+encodeURIComponent(listingFingerprint(value)):key;
}
export function parsePortfolioPositionKey(key){
  if(typeof key!=='string')return null;
  const split=key.indexOf('#'),base=split<0?key:key.slice(0,split),parsed=parsePortfolioInstrumentKey(base);
  if(!parsed||parsed.key!==base)return null;
  if(split<0)return {base,identity:null,parsed};
  try{
    const [owner,series,securityId,isins]=JSON.parse(decodeURIComponent(key.slice(split+1)));
    const identity=normalizeListingIdentity({key:owner,id:owner,series,securityId,isins},base);
    return exactListingIdentity(identity)&&portfolioPositionKey({instrumentKey:base,listingIdentity:identity})===key
      ?{base,identity,parsed}:null;
  }catch{return null;}
}
export function positionKeyLabel(key){
  const target=parsePortfolioPositionKey(key);
  if(!target?.identity)return key;
  const i=target.identity;
  return [target.base,i.series,i.securityId,i.isins.join(' / ')].filter(Boolean).join(' · ');
}
export function tradesForPosition(transactions,key,date){
  return transactions.filter(t=>(!date||t.date<=date)&&portfolioPositionKey(t)===key);
}
