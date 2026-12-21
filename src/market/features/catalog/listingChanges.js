import {canonicalInstrumentKey} from '../../contracts/instrumentIdentity.js';
import {parseCatalogueCsv} from './instrumentMaster.js';
import {validDay} from '../history/historyQuality.js';
const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const clean=s=>String(s??'').trim();
const nameKey=s=>clean(s).toUpperCase().replace(/[^A-Z0-9]/g,'');
function dateOf(s){
  const match=/^(\d{1,2})-([A-Z]{3})-(\d{4})$/.exec(clean(s).toUpperCase());
  if(!match)return null;
  const [,day,mon,year]=match,m=months.indexOf(mon)+1,date=year+'-'+String(m).padStart(2,'0')+'-'+day.padStart(2,'0'),t=Date.parse(date);
  return m&&Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===date?date:null;
}
export function normalizeNseChanges(text,checkedAt,fileName){
  const [header,...rows]=parseCatalogueCsv(text.replace(/^\uFEFF/,''));
  const labels=header?.map(s=>clean(s).toUpperCase())??[],get=(row,s)=>clean(row[labels.indexOf(s)]);
  const symbolChange=['OLD SYMBOL','NEW SYMBOL','NAME OF THE COMPANY','EFFECTIVE DATE'].every(s=>labels.includes(s));
  const nameChange=['SYMBOL','OLD NAME OF THE COMPANY','NEW NAME OF THE COMPANY','EFFECTIVE DATE'].every(s=>labels.includes(s));
  if(!symbolChange&&!nameChange)throw new Error('Choose the official NSE symbol-change or company-name-change CSV');
  const changes=[],rejected=[];
  for(const row of rows){
    const date=dateOf(get(row,'EFFECTIVE DATE')),oldSymbol=(symbolChange?get(row,'OLD SYMBOL'):get(row,'SYMBOL')).toUpperCase(),newSymbol=(symbolChange?get(row,'NEW SYMBOL'):get(row,'SYMBOL')).toUpperCase();
    const oldName=symbolChange?get(row,'NAME OF THE COMPANY'):get(row,'OLD NAME OF THE COMPANY'),newName=symbolChange?oldName:get(row,'NEW NAME OF THE COMPANY');
    const key=canonicalInstrumentKey('NSE',newSymbol);
    if(!date||!key||!canonicalInstrumentKey('NSE',oldSymbol)||!oldName||!newName){rejected.push('INVALID_CHANGE');continue;}
    changes.push({id:[symbolChange?'SYMBOL':'NAME',oldSymbol,newSymbol,oldName,newName,date].join('|'),kind:symbolChange?'SYMBOL':'NAME',date,oldSymbol,newSymbol,oldName,newName,key,checkedAt,fileName});
  }
  return {records:[],changes,rejected,received:rows.length};
}
// An alias is discoverable only after exact future-facing symbol plus
// corroborating issuer name. Never redirect a prior symbol automatically.
export function reconcileListingChanges(records,changes,conflicts=new Set()){
  const target=new Map();
  for(const r of records)if(r.venue==='NSE'){if(!target.has(r.key))target.set(r.key,[]);target.get(r.key).push(r);}
  const byId=new Map(),linked=new Set();
  for(const c of changes){
    if(c.date>String(c.checkedAt??'').slice(0,10))continue;
    const candidates=target.get(c.key)??[];
    if(candidates.length!==1)continue;
    const r=candidates[0],names=[r.name,...(r.aliases??[])].map(nameKey);
    if(conflicts.has(r.id)||!names.includes(nameKey(c.newName)))continue;
    if(!byId.has(r.id))byId.set(r.id,[]);
    byId.get(r.id).push(c);linked.add(c.id);
  }
  return {records:records.map(r=>{
    const c=byId.get(r.id);if(!c)return r;
    return {...r,listingChanges:c.sort((a,b)=>b.date.localeCompare(a.date)),aliases:[...new Set([...(r.aliases??[]),...c.map(v=>v.oldName),...c.filter(v=>v.kind==='SYMBOL').map(v=>v.oldSymbol)])].slice(-40)};
  }),changes:changes.map(c=>({...c,linked:linked.has(c.id)}))};
}
export function normalizeObservedListingRows(rows,checkedAt,fileName,reportDigest=null){
  const records=[],rejected=[];
  for(const r of rows??[]){
    const [venue,code]=String(r.key??'').split(':');
    if(!['NSE','BSE'].includes(venue)||canonicalInstrumentKey(venue,code)!==r.key||!r.name||!r.series||!/^\d+$/.test(r.securityId)||!validDay(r.date)||!(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/).test(r.isin)){rejected.push('INVALID_OBSERVED_IDENTITY');continue;}
    records.push({id:r.key+':'+r.series,key:r.key,type:'EQUITY',venue,code,name:r.name,series:r.series,securityId:r.securityId,ticker:r.ticker,
      isins:[r.isin],source:'Owner-authorized '+venue+' cash report identity',fileName,reportDigest,checkedAt,observedSession:r.date,activeStatus:'UNKNOWN',assetClass:'UNCLASSIFIED_CASH_REPORT',aliases:r.ticker&&r.ticker!==code?[r.ticker]:[]});
  }
  return {records,rejected,received:rows?.length??0};
}
