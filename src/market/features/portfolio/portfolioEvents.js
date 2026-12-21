import {markSourceIsVerified,validLocalSourceMark} from './localSourceMark.js';
import {listingFingerprint,portfolioPositionKey,parsePortfolioPositionKey,positionKeyLabel} from './listingIdentity.js';
import {validDay} from '../history/historyQuality.js';
import {isInrCurrency,validateTransactionInputs} from './portfolioAccounting.js';
import {relieveFifoBasis} from './portfolioLots.js';
import {calcXirr} from '../../math/index.js';

export const EVENT_TYPES=['DEPOSIT','WITHDRAWAL','DIVIDEND','FEE','SPLIT','BONUS'];
const corporate=type=>['SPLIT','BONUS'].includes(type);
const positive=x=>x!==''&&x!=null&&Number.isFinite(Number(x))&&Number(x)>0;
export function normalizePortfolioEvent(e){
  if(!e||!EVENT_TYPES.includes(e.type)||!validDay(e.date)||!String(e.id??'').trim()||String(e.id).length>128||
    e.sequenceIndex===''||e.sequenceIndex==null||!Number.isInteger(Number(e.sequenceIndex))||Number(e.sequenceIndex)<0||Number(e.sequenceIndex)>999)
    throw new Error('Event needs explicit type, valid date, ID and sequence 0–999');
  if(!isInrCurrency(e.currency))throw new Error('Account events support INR only');
  const key=String(e.instrumentKey??'').trim();
  if((corporate(e.type)||e.type==='DIVIDEND')&&!parsePortfolioPositionKey(key))throw new Error('A valid instrument key is required');
  if(corporate(e.type)&&parsePortfolioPositionKey(key)?.parsed.type!=='EQUITY')throw new Error('Stock splits and bonuses require an equity key');
  if(corporate(e.type)&&(!positive(e.numerator)||!positive(e.denominator)||![e.numerator,e.denominator].every(v=>Number.isSafeInteger(Number(v)))))throw new Error('Enter an explicit positive integer share ratio');
  if(!corporate(e.type)&&!positive(e.amount))throw new Error('Enter the actual positive cash amount in INR');
  return {id:String(e.id),type:e.type,date:e.date,sequenceIndex:Number(e.sequenceIndex),instrumentKey:corporate(e.type)||e.type==='DIVIDEND'?key:'',
    amount:corporate(e.type)?null:Number(e.amount),numerator:corporate(e.type)?Number(e.numerator):null,
    denominator:corporate(e.type)?Number(e.denominator):null,reference:String(e.reference??'').trim().slice(0,1000)};
}
export function replayAccountEvents(transactions,events,marks,asOf){
  if(!validDay(asOf))throw new Error('Choose a valid valuation date');
  const warnings=[],positions=new Map(),flows=[],items=[],seen=new Set(),oversells=[];
  let cash=0,realized=0,dividends=0,expenses=0,complete=true,funded=false,unknownFees=false;
  const fail=msg=>{warnings.push(msg);complete=false;};
  const admit=item=>{
    if(!String(item.id??'').trim()){fail('Missing ledger record ID');return;}
    if(seen.has(item.id)){fail('Duplicate ledger record ID '+item.id);return;}
    seen.add(item.id);items.push(item);
  };
  for(const raw of transactions??[]){
    const result=validateTransactionInputs(raw);
    if(!result.ok){fail('Invalid trade '+(raw.id??''));continue;}
    const t=result.sanitized;if(t.date<=asOf)admit({...t,id:raw.id,trade:true});
  }
  for(const raw of events??[]){
    try{const e=normalizePortfolioEvent(raw);if(e.date<=asOf)admit(e);}catch(err){fail(err.message);}
  }
  items.sort((a,b)=>a.date.localeCompare(b.date)||a.sequenceIndex-b.sequenceIndex||Number(!!b.trade)-Number(!!a.trade)||String(a.createdAt??'').localeCompare(String(b.createdAt??''))||String(a.id).localeCompare(String(b.id)));
  for(let i=0;i<items.length;i++){
    const e=items[i],prior=items[i-1];
    if(prior&&prior.date===e.date&&prior.sequenceIndex===e.sequenceIndex&&(!prior.trade||!e.trade))fail('Ambiguous event order '+e.date+' sequence '+e.sequenceIndex);
    if(e.trade||corporate(e.type)){
      let key=e.trade?portfolioPositionKey(e):e.instrumentKey;
      if(!e.trade&&!parsePortfolioPositionKey(key)?.identity){
        const candidates=[...positions.values()].filter(p=>p.instrumentKey===key&&p.units>0);
        if(candidates.length>1){fail('Ambiguous share action; choose exact listing for '+key);continue;}
        if(candidates.length===1)key=candidates[0].key;
      }
      const p=positions.get(key)??{key,instrumentKey:e.trade?e.instrumentKey:parsePortfolioPositionKey(key)?.base,listingIdentity:e.listingIdentity??null,units:0,basis:0,realized:0,lots:[],unknownFees:false,lastChange:e.date};
      positions.set(key,p);
      const fingerprint=listingFingerprint(e.listingIdentity);
      if(fingerprint&&p.listingFingerprint&&fingerprint!==p.listingFingerprint){fail('Conflicting exact listing identities for '+p.key);continue;}
      if(fingerprint)p.listingFingerprint=fingerprint;
      p.lastChange=e.date;
      if(e.trade&&e.fee===null){unknownFees=p.unknownFees=true;fail('Unknown trade fee for '+e.id+'; enter actual fee or explicit zero');}
      if(e.type==='BUY'){
        const cost=e.quantity*e.price+(e.fee??0);
        p.lots.push({id:e.id,date:e.date,units:e.quantity,basis:cost});
        p.units+=e.quantity;p.basis+=cost;cash-=cost;
      }
      else if(e.type==='SELL'){
        const sale=relieveFifoBasis(p.lots,e.quantity);
        if(!sale){
          const message='Cannot sell '+e.quantity+' units of '+positionKeyLabel(p.key)+' on '+e.date+' with '+p.units+' available';
          oversells.push({id:e.id,key:p.key,date:e.date,quantity:e.quantity,available:p.units,message});
          fail('Oversold '+p.key+' on '+e.date);
          continue;
        }
        const net=e.quantity*e.price-(e.fee??0);
        p.lots=sale.lots;
        p.units-=e.quantity;p.basis-=sale.basis;p.realized+=net-sale.basis;realized+=net-sale.basis;cash+=net;
      }else{
        if(p.units<=0){fail(e.type+' requires recorded holdings '+p.key+' on '+e.date);continue;}
        const ratio=e.numerator/e.denominator;
        if(e.type==='BONUS'){
          // Analytical no-cash-consideration grant: new shares enter FIFO on
          // the effective date; existing acquisition lots keep their basis.
          const added=p.units*ratio;p.units+=added;
          p.lots.push({id:e.id,date:e.date,units:added,basis:0});
        }else{
          p.units*=ratio;
          for(const lot of p.lots)lot.units*=ratio;
        }
        if(Math.abs(p.units-Math.round(p.units))>1e-8)fail('Fractional entitlement unresolved for '+p.key+' on '+e.date);
      }
      if(Math.abs(p.units)<1e-8){p.units=0;p.basis=0;p.lots=[];}
      if(![p.units,p.basis,p.realized].every(Number.isFinite))fail('Accounting range exceeded for '+p.key);
    }else if(e.type==='DEPOSIT'){funded=true;cash+=e.amount;flows.push({date:e.date,amount:-e.amount});}
    else if(e.type==='WITHDRAWAL'){cash-=e.amount;flows.push({date:e.date,amount:e.amount});}
    else if(e.type==='DIVIDEND'){cash+=e.amount;dividends+=e.amount;}
    else if(e.type==='FEE'){cash-=e.amount;expenses+=e.amount;}
    if(!unknownFees&&cash<-.005)fail('Cash deficit after '+e.type+' on '+e.date+'; verify funding/order');
  }
  if(!funded&&items.length)fail('No explicit opening funding/deposit; cash and account return are incomplete');
  let securities=0;
  for(const p of positions.values()){
    const mark=marks?.[p.key];
    p.value=p.units===0?0:mark?.asOfDate===asOf&&positive(mark.price)&&markSourceIsVerified(mark)&&(!mark.localSource||validLocalSourceMark(mark.localSource,p.key,mark.price,asOf,transactions??[]))?p.units*Number(mark.price):null;
    p.unrealized=p.unknownFees||p.value===null?null:p.value-p.basis;
    if(p.value===null){fail('Same-date price mark required for '+positionKeyLabel(p.key));}else securities+=p.value;
  }
  const total=complete&&funded&&Number.isFinite(cash+securities)?cash+securities:null;
  for(const p of positions.values())if(p.unknownFees){p.basis=null;p.realized=null;p.lots=p.lots.map(l=>({...l,basis:null}));}
  const unrealized=complete&&[...positions.values()].every(p=>p.unrealized!==null)?[...positions.values()].reduce((sum,p)=>sum+p.unrealized,0):null;
  const terminal=total===null?null:calcXirr([...flows,{date:asOf,amount:total}]);
  return {positions:[...positions.values()],cash:unknownFees?null:cash,realized:unknownFees?null:realized,unrealized,dividends,expenses,total,complete:total!==null,warnings:[...new Set(warnings)],oversells,xirr:terminal?.ok?terminal:null,
    xirrReason:terminal&&!terminal.ok?terminal.message??terminal.error:null};
}

// Keep existing damaged ledgers repairable without allowing a new or larger shortfall.
export function findNewOversell(previousTrades, trades, previousEvents = [], events = previousEvents) {
  const replay = (rows, accountEvents) => {
    const lastDay = rows.reduce((latest,row)=>validDay(row?.date)&&row.date>latest?row.date:latest,'');
    return lastDay?replayAccountEvents(rows,accountEvents,{},lastDay).oversells:[];
  };
  const proposed = replay(trades,events);
  if (!proposed.length) return null;
  const previous = replay(previousTrades,previousEvents);
  return proposed.find(next=>!previous.some(prior=>prior.id===next.id&&prior.key===next.key&&prior.date===next.date&&
    next.quantity<=prior.quantity&&next.quantity-next.available<=prior.quantity-prior.available+1e-8))??null;
}
