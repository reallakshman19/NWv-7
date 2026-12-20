import {parsePortfolioInstrumentKey} from '../../contracts/instrumentIdentity.js';
import {validDay} from '../history/historyQuality.js';
import {validateTransactionInputs} from './portfolioAccounting.js';
import {calcXirr} from '../../math/index.js';

export const EVENT_TYPES=['DEPOSIT','WITHDRAWAL','DIVIDEND','FEE','SPLIT','BONUS'];
const corporate=type=>['SPLIT','BONUS'].includes(type);
const positive=x=>x!==''&&x!=null&&Number.isFinite(Number(x))&&Number(x)>0;
export function normalizePortfolioEvent(e){
  if(!e||!EVENT_TYPES.includes(e.type)||!validDay(e.date)||!String(e.id??'').trim()||String(e.id).length>128||
    e.sequenceIndex===''||e.sequenceIndex==null||!Number.isInteger(Number(e.sequenceIndex))||Number(e.sequenceIndex)<0||Number(e.sequenceIndex)>999)
    throw new Error('Event needs explicit type, valid date, ID and sequence 0–999');
  const key=String(e.instrumentKey??'').trim();
  if((corporate(e.type)||e.type==='DIVIDEND')&&!parsePortfolioInstrumentKey(key))throw new Error('A valid instrument key is required');
  if(corporate(e.type)&&parsePortfolioInstrumentKey(key)?.type!=='EQUITY')throw new Error('Stock splits and bonuses require an equity key');
  if(corporate(e.type)&&(!positive(e.numerator)||!positive(e.denominator)||![e.numerator,e.denominator].every(v=>Number.isSafeInteger(Number(v)))))throw new Error('Enter an explicit positive integer share ratio');
  if(!corporate(e.type)&&!positive(e.amount))throw new Error('Enter the actual positive cash amount in INR');
  return {id:String(e.id),type:e.type,date:e.date,sequenceIndex:Number(e.sequenceIndex),instrumentKey:corporate(e.type)||e.type==='DIVIDEND'?key:'',
    amount:corporate(e.type)?null:Number(e.amount),numerator:corporate(e.type)?Number(e.numerator):null,
    denominator:corporate(e.type)?Number(e.denominator):null,reference:String(e.reference??'').trim().slice(0,1000)};
}
export function replayAccountEvents(transactions,events,marks,asOf){
  if(!validDay(asOf))throw new Error('Choose a valid valuation date');
  const warnings=[],positions=new Map(),flows=[],items=[];
  let cash=0,realized=0,dividends=0,expenses=0,complete=true,funded=false;
  const fail=msg=>{warnings.push(msg);complete=false;};
  for(const raw of transactions??[]){
    const result=validateTransactionInputs(raw);
    if(!result.ok){fail('Invalid trade '+(raw.id??''));continue;}
    const t=result.sanitized;if(t.date<=asOf)items.push({...t,id:raw.id,trade:true});
  }
  for(const raw of events??[]){
    try{const e=normalizePortfolioEvent(raw);if(e.date<=asOf)items.push(e);}catch(err){fail(err.message);}
  }
  items.sort((a,b)=>a.date.localeCompare(b.date)||a.sequenceIndex-b.sequenceIndex||Number(!!b.trade)-Number(!!a.trade)||String(a.id).localeCompare(String(b.id)));
  for(let i=0;i<items.length;i++){
    const e=items[i],prior=items[i-1];
    if(prior&&prior.date===e.date&&prior.sequenceIndex===e.sequenceIndex&&(!prior.trade||!e.trade))fail('Ambiguous event order '+e.date+' sequence '+e.sequenceIndex);
    if(e.trade||corporate(e.type)){
      const p=positions.get(e.instrumentKey)??{key:e.instrumentKey,units:0,basis:0,realized:0,lastChange:e.date};
      positions.set(e.instrumentKey,p);p.lastChange=e.date;
      if(e.type==='BUY'){const cost=e.quantity*e.price+e.fee;p.units+=e.quantity;p.basis+=cost;cash-=cost;}
      else if(e.type==='SELL'){
        if(e.quantity>p.units+1e-8){fail('Oversold '+p.key+' on '+e.date);continue;}
        const basis=p.basis*e.quantity/p.units,net=e.quantity*e.price-e.fee;
        p.units-=e.quantity;p.basis-=basis;p.realized+=net-basis;realized+=net-basis;cash+=net;
      }else{
        if(p.units<=0){fail(e.type+' requires recorded holdings '+p.key+' on '+e.date);continue;}
        const ratio=e.numerator/e.denominator;
        p.units*=e.type==='BONUS'?1+ratio:ratio;
        if(Math.abs(p.units-Math.round(p.units))>1e-8)fail('Fractional entitlement unresolved for '+p.key+' on '+e.date);
      }
      if(Math.abs(p.units)<1e-8){p.units=0;p.basis=0;}
      if(![p.units,p.basis,p.realized].every(Number.isFinite))fail('Accounting range exceeded for '+p.key);
    }else if(e.type==='DEPOSIT'){funded=true;cash+=e.amount;flows.push({date:e.date,amount:-e.amount});}
    else if(e.type==='WITHDRAWAL'){cash-=e.amount;flows.push({date:e.date,amount:e.amount});}
    else if(e.type==='DIVIDEND'){cash+=e.amount;dividends+=e.amount;}
    else if(e.type==='FEE'){cash-=e.amount;expenses+=e.amount;}
    if(cash<-.005)fail('Cash deficit after '+e.type+' on '+e.date+'; verify funding/order');
  }
  if(!funded&&items.length)fail('No explicit opening funding/deposit; cash and account return are incomplete');
  let securities=0;
  for(const p of positions.values()){
    const mark=marks?.[p.key];
    p.value=p.units===0?0:mark?.asOfDate===asOf&&positive(mark.price)?p.units*Number(mark.price):null;
    if(p.value===null){fail('Same-date price mark required for '+p.key);}else securities+=p.value;
  }
  const total=complete&&funded&&Number.isFinite(cash+securities)?cash+securities:null;
  const terminal=total===null?null:calcXirr([...flows,{date:asOf,amount:total}]);
  return {positions:[...positions.values()],cash,realized,dividends,expenses,total,complete:total!==null,warnings:[...new Set(warnings)],xirr:terminal?.ok?terminal:null,
    xirrReason:terminal&&!terminal.ok?terminal.message??terminal.error:null};
}
