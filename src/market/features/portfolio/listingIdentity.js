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
  return {key,id:value.id,series,securityId,isin:isins.length===1?isins[0]:null,isins};
}
export function listingFromCatalogue(row){
  return normalizeListingIdentity({key:row.key,id:row.id,series:row.series??null,securityId:row.securityId??null,isins:row.isins??[]},row.key);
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
  const trades=transactions.filter(t=>t.instrumentKey===key&&(!date||t.date<=date));
  if(!trades.length)return {identity:null,reason:'No holding records for selected date'};
  const identities=trades.map(t=>normalizeListingIdentity(t.listingIdentity,key));
  const qualified=identities.filter(Boolean),fingerprints=new Set(qualified.map(listingFingerprint));
  if(fingerprints.size>1)return {identity:null,reason:'Conflicting listing identities; reconcile individual trades'};
  if(identities.some(i=>!exactListingIdentity(i)))return {identity:null,reason:'Select a complete exact listing for every trade before applying a local source mark'};
  return {identity:identities[0],reason:null};
}
