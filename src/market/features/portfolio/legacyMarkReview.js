import {parsePortfolioPositionKey} from './listingIdentity.js';
import {validDay} from '../history/historyQuality.js';

// Only a review candidate, never a price oracle. Legacy base-key marks remain
// in the original slot (including source fields) and are not migrated by this.
export function legacyMarkReview(key,marks,today){
  const target=parsePortfolioPositionKey(key);
  if(!target?.identity||!marks||Object.hasOwn(marks,key)||!Object.hasOwn(marks,target.base))return null;
  const legacy=marks[target.base];
  if(!validDay(today)||!validDay(legacy?.asOfDate)||legacy.asOfDate>today||
      typeof legacy.price!=='number'||!Number.isFinite(legacy.price)||legacy.price<=0||
      !Number.isSafeInteger(Math.round(legacy.price*10000))||Math.round(legacy.price*10000)/10000!==legacy.price)return null;
  return {base:target.base,date:legacy.asOfDate,price:legacy.price,
    priorSource:legacy.localSource?'local report (unqualified)':legacy.sourceReceipt?'reported NAV (unqualified)':'manual'};
}
