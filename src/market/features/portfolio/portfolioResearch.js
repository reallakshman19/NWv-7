import {listingFingerprint,portfolioPositionKey,positionKeyLabel} from './listingIdentity.js';
import { sortTransactions,validateTransactionInputs } from './portfolioAccounting.js';
import { validateSourceReceipt } from '../../contracts/sourceReceipt.js';
import { validDay } from '../history/historyQuality.js';

// Analytical FIFO alongside the existing moving-average accounting. Quantity is
// represented in integer 1e-4 units; fees are included in acquisition/disposal.
export function calculateFifoLots(transactions,asOf){
  const positions=new Map(),seenIds=new Set();
  for(const raw of sortTransactions(transactions)){
    let key=raw.instrumentKey;try{key=portfolioPositionKey(raw);}catch{/* validation below */}
    if(!positions.has(key))positions.set(key,{key,label:positionKeyLabel(key),lots:[],realized:0,quantity:0,cost:0,valid:true});
    const pos=positions.get(key);
    if(!pos.valid)continue;
    if(raw.id&&seenIds.has(raw.id)){pos.valid=false;pos.reason='Repeated transaction ID';continue;}
    if(raw.id)seenIds.add(raw.id);
    const validation=validateTransactionInputs(raw);
    if(!validation.ok||!validDay(raw.date)||raw.date>asOf){pos.valid=false;pos.reason='Invalid or future-dated ledger transaction';continue;}
    const tx=validation.sanitized,qty=Math.round(tx.quantity*10000);
    const fingerprint=listingFingerprint(tx.listingIdentity);
    if(fingerprint&&pos.listingFingerprint&&fingerprint!==pos.listingFingerprint){pos.valid=false;pos.reason='Conflicting exact listing identities';continue;}
    if(fingerprint)pos.listingFingerprint=fingerprint;
    if(tx.fee===null){pos.valid=false;pos.reason='Unknown transaction fee';continue;}
    if(tx.type==='BUY'){
      const basis=tx.quantity*tx.price+tx.fee;
      pos.lots.push({units:qty,unitCost:basis/qty,date:tx.date,id:raw.id});
      pos.quantity+=qty;
    }else{
      if(qty>pos.quantity){pos.valid=false;pos.reason='Oversold position';continue;}
      let left=qty,cost=0;
      while(left>0){
        const lot=pos.lots[0],used=Math.min(left,lot.units);
        cost+=used*lot.unitCost;lot.units-=used;left-=used;
        if(lot.units===0)pos.lots.shift();
      }
      pos.quantity-=qty;
      pos.realized+=tx.quantity*tx.price-tx.fee-cost;
    }
    if(!Number.isSafeInteger(pos.quantity)||!Number.isFinite(pos.realized)){pos.valid=false;pos.reason='Accounting range exceeded';}
  }
  return [...positions.values()].map(p=>({...p,quantity:p.valid?p.quantity/10000:null,
    cost:p.valid?p.lots.reduce((s,l)=>s+l.units*l.unitCost,0):null,realized:p.valid?p.realized:null}));
}

export function datedCoverage(valuation){
  const groups=new Map(),missing=[];
  for(const p of valuation.positions.filter(p=>p.currentQty>0)){
    if(!p.hasValuation||p.unknownFees||!p.priceAsOfDate||valuation.futureTrade||p.status==='INVALID_LEDGER'){
      missing.push({key:positionKeyLabel(p.positionKey??p.instrumentKey),reason:p.markStatus||'Ledger unavailable'});continue;
    }
    const date=p.priceAsOfDate;
    if(!groups.has(date))groups.set(date,{date,value:0,cost:0,keys:[]});
    const group=groups.get(date);group.value+=p.currentValue;group.cost+=p.remainingCostBasis;group.keys.push(positionKeyLabel(p.positionKey??p.instrumentKey));
  }
  return {groups:[...groups.values()].sort((a,b)=>b.date.localeCompare(a.date)),missing};
}

export function qualifiedNavMark(position,observation,previous,asOf,latestTradeDate){
  const key=position.positionKey??position.instrumentKey;
  const reject=reason=>({key,previous,ok:false,reason});
  if(key!==position.instrumentKey)return reject('Exact listing requires source ISIN binding; use a local original NAV history mark');
  const r=observation?.receipt;
  if(!observation||observation.delivery==='cache'||observation.delivery==='imported'||!r||!validateSourceReceipt(r).ok||r.sourceId!=='mfapi'||r.state!=='READY'||
    r.validity!=='VALID'||r.providerAsOf!==observation.date||String(observation.schemeCode)!==position.symbol||!r.originalUrl||
    !new RegExp('^/mf/'+position.symbol+'(?:/latest)?$').test(new URL(r.originalUrl).pathname))return reject('No newly qualified exact-scheme NAV receipt');
  if(!validDay(observation.date)||observation.date>asOf||observation.date<latestTradeDate||
    !Number.isFinite(observation.nav)||observation.nav<=0)return reject('Invalid date/value or NAV predates latest transaction');
  if(previous&&previous.asOfDate>observation.date)return reject('Existing mark is newer');
  if(previous&&previous.asOfDate===observation.date&&previous.price!==observation.nav)return reject('Same-date mark differs; review and edit manually');
  return {key,previous,ok:true,price:observation.nav,date:observation.date,receipt:r};
}
