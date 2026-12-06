// Startup-only migration. Preserve unresolved local records; never transmit them.
import {canonicalNseLegacySymbol,canonicalFundCode,MAX_SAVED_EQUITIES,MAX_SAVED_FUNDS} from '../market/contracts/instrumentIdentity.js';
const OLD_KEY = /^nw\d+\.(.+)$/;
const APP_KEY = /^(?:market[.-]|india-watchlist\.|omr-inr\.|following\.|weather\.timeline-hours\.)/;
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const arrayRules = {
  'india-watchlist.v1': [canonicalNseLegacySymbol,MAX_SAVED_EQUITIES],
  'market-saved-funds.v1': [canonicalFundCode,MAX_SAVED_FUNDS],
};
function validPortfolio(v){
  return object(v)&&v.version===1&&Array.isArray(v.portfolios)&&v.portfolios.length<=5&&v.portfolios.every(p=>object(p)&&typeof p.id==='string'&&Array.isArray(p.transactions)&&object(p.manualPriceMarks))&&new Set(v.portfolios.map(p=>p.id)).size===v.portfolios.length;
}
function parse(raw){try{return JSON.parse(raw);}catch{return undefined;}}
function plan(suffix,oldRaw,currentRaw,storage){
  const rule=arrayRules[suffix];
  if(rule){
    const [identity,limit]=rule, old=parse(oldRaw), current=currentRaw===null?[]:parse(currentRaw);
    if(!Array.isArray(old)||!Array.isArray(current)||[...old,...current].some(v=>!identity(v)))return null;
    // V2 is authoritative after a user edit; do not resurrect removed V1 symbols.
    if(suffix==='india-watchlist.v1'&&storage.getItem('newsapp.market-watchlist.v2')!==null){
      return currentRaw===oldRaw?currentRaw:null;
    }
    const seen=new Set(),merged=[];
    for(const value of [...current,...old]){
      const id=identity(value);
      if(!seen.has(id)){seen.add(id);merged.push(value);}
    }
    if(merged.length>limit)return null;
    return currentRaw===null?oldRaw:merged.length===current.length?currentRaw:JSON.stringify(merged);
  }
  if(suffix==='market-portfolio.v1'){
    const old=parse(oldRaw),current=currentRaw===null?null:parse(currentRaw);
    if(!validPortfolio(old)||(currentRaw!==null&&!validPortfolio(current)))return null;
    if(currentRaw===null||currentRaw===oldRaw)return oldRaw;
    // Distinct portfolios are safe to recover. Different versions of the same
    // portfolio require explicit reconciliation: never infer transaction identity.
    const merged=[...current.portfolios];
    for(const p of old.portfolios){
      const existing=merged.find(x=>x.id===p.id);
      if(existing){if(JSON.stringify(existing)!==JSON.stringify(p))return null;}
      else merged.push(p);
    }
    if(merged.length>5)return null;
    if(merged.length===current.portfolios.length)return currentRaw;
    return JSON.stringify({...current,portfolios:merged,revision:Math.max(Number(current.revision)||0,Number(old.revision)||0)+1,lastModified:new Date().toISOString()});
  }
  // Other known JSON records retain existing precedence; no unsafe deep merge.
  if(suffix.startsWith('market')&&parse(oldRaw)===undefined)return null;
  return currentRaw===null||currentRaw===oldRaw?oldRaw:null;
}
export function migrateStorageIdentity(storage){
  const result={copied:0,reconciled:0,retained:0,unavailable:false};
  if(!storage){result.unavailable=true;return result;}
  try{
    const keys=Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(Boolean);
    for(const key of keys){
      const match=OLD_KEY.exec(key);
      if(!match||!APP_KEY.test(match[1]))continue;
      const target='newsapp.'+match[1];
      try{
        const value=storage.getItem(key);
        if(value===null)continue;
        const existing=storage.getItem(target);
        const next=plan(match[1],value,existing,storage);
        if(next===null){result.retained++;continue;}
        // Check both records again before writing. A failed write/readback leaves
        // the original untouched and the next startup can retry.
        if(storage.getItem(key)!==value||storage.getItem(target)!==existing){result.retained++;continue;}
        if(existing!==next)storage.setItem(target,next);
        if(storage.getItem(target)!==next||storage.getItem(key)!==value){result.retained++;continue;}
        storage.removeItem(key);
        if(existing===null)result.copied++;
        else if(existing!==next)result.reconciled++;
      }catch{result.retained++;}
    }
  }catch{result.unavailable=true;}
  return result;
}
export const storageIdentityMigrationStatus=typeof window==='undefined'?null:(()=>{
  try{return migrateStorageIdentity(window.localStorage);}
  catch{return {copied:0,reconciled:0,retained:0,unavailable:true};}
})();
