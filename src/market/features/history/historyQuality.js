import { parseCatalogueCsv } from '../catalog/instrumentMaster.js';
import { parsePortfolioInstrumentKey } from '../../contracts/instrumentIdentity.js';

const DAY=86400000;
export function validDay(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const t=Date.parse(value);
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===value;
}
export function navSeriesQuality(observations, {today=new Date().toISOString().slice(0,10)}={}) {
  const seen=new Map(); let invalid=0,duplicates=0;
  for(const row of observations??[]) {
    if(!validDay(row.date)||row.date>today||!Number.isFinite(row.nav)||row.nav<=0){invalid++;continue;}
    if(seen.has(row.date)){if(seen.get(row.date)!==row.nav)throw new Error('Conflicting NAV at '+row.date);duplicates++;}
    seen.set(row.date,row.nav);
  }
  const bars=[...seen].sort(([a],[b])=>a.localeCompare(b)).map(([date,close])=>({date,close}));
  return {bars,quality:qualityOf(bars,{received:observations?.length??0,invalid,duplicates,interval:'1d'})};
}
export function qualityOf(bars,{received,invalid,duplicates,interval}) {
  let weekdayGaps=0,unevenIntervals=0;
  const minuteSteps={'1m':1,'5m':5,'15m':15,'1h':60};
  for(let i=1;i<bars.length;i++){
    const prev=Date.parse(bars[i-1].date),curr=Date.parse(bars[i].date);
    if(interval==='1d'){
      const days=Math.round((curr-prev)/DAY)-1;
      // Count weekday candidates, not confirmed missed exchange sessions.
      const weeks=Math.floor(days/7);weekdayGaps+=weeks*5;
      for(let d=weeks*7+1;d<=days;d++)if(![0,6].includes(new Date(prev+d*DAY).getUTCDay()))weekdayGaps++;
    }else if(curr-prev!==minuteSteps[interval]*60000)unevenIntervals++;
  }
  return {received,accepted:bars.length,invalid,duplicates,first:bars[0]?.date??null,last:bars.at(-1)?.date??null,
    weekdayGaps,unevenIntervals,volumeBars:bars.filter(b=>Number.isFinite(b.volume)).length,
    ohlcBars:bars.filter(b=>Number.isFinite(b.open)).length};
}

export const HISTORY_INTERVALS=['1d','1m','5m','15m','1h'];
export const PRICE_BASES=['unadjusted','adjusted supplied','unknown'];
// Native official NSE equity bhavcopy (CSV extracted from the downloaded ZIP).
// No live network scraping; the owner chooses authorized local files.
function nativeNseRows(files,key,interval,basis){
  if(!key.startsWith('NSE:')||interval!=='1d'||basis!=='unadjusted')throw new Error('NSE bhavcopy requires NSE identity, daily interval and unadjusted basis');
  const rows=[],identities=new Set();
  for(const file of files){
    const [header,...data]=parseCatalogueCsv(file.replace(/^\uFEFF/,''));
    const columns=header.map(v=>v.trim().toLowerCase());
    const required=['traddt','bizdt','sgmt','src','fininstrmtp','fininstrmid','isin','tckrsymb','sctysrs','opnpric','hghpric','lwpric','clspric','ttltradgvol'];
    if(required.some(c=>!columns.includes(c)))throw new Error('Invalid native NSE bhavcopy header');
    const get=(row,c)=>row[columns.indexOf(c)]?.trim()??'';
    for(const row of data){
      if(get(row,'tckrsymb')!==key.slice(4)||get(row,'sctysrs')!=='EQ')continue;
      if(get(row,'src')!=='NSE'||get(row,'sgmt')!=='CM'||get(row,'fininstrmtp')!=='STK'||
        !get(row,'fininstrmid')||!get(row,'isin')||get(row,'traddt')!==get(row,'bizdt'))throw new Error('NSE source or listing identity mismatch');
      identities.add(get(row,'isin')+'|'+get(row,'fininstrmid'));
      rows.push([key,interval,get(row,'traddt'),...['opnpric','hghpric','lwpric','clspric','ttltradgvol'].map(c=>get(row,c))]);
    }
  }
  if(identities.size>1)throw new Error('NSE listing identifiers changed across files; reconcile before combining');
  if(!rows.length)throw new Error('Selected NSE EQ listing was not present in the supplied reports');
  return ['instrumentKey,interval,date,open,high,low,close,volume',...rows.map(r=>r.join(','))].join('\n');
}
export function normalizeEquityHistory(csv,{instrumentKey,interval,priceBasis,fileName,now=Date.now()}) {
  const identity=parsePortfolioInstrumentKey(instrumentKey);
  if(!identity||identity.type!=='EQUITY'||identity.exchange==='BSE'&&!/^\d+$/.test(identity.symbol))throw new Error('Enter a venue-specific equity key (NSE:SYMBOL or BSE:security code)');
  if(!HISTORY_INTERVALS.includes(interval)||!PRICE_BASES.includes(priceBasis))throw new Error('Choose interval and price basis');
  const files=Array.isArray(csv)?csv:[csv];
  const native=files.every(file=>/^\uFEFF?TradDt,BizDt,/i.test(file)||/^TradDt,BizDt,/i.test(file));
  if(native)csv=nativeNseRows(files,instrumentKey,interval,priceBasis);
  else if(files.length===1)csv=files[0];
  else throw new Error('Multiple files are supported for native NSE bhavcopy only; combine standardized CSVs explicitly.');
  const [header,...rows]=parseCatalogueCsv(csv.replace(/^\uFEFF/,''));
  const cols=header?.map(v=>v.trim().toLowerCase())??[];
  const required=['instrumentkey','interval','date','open','high','low','close','volume'];
  if(required.some(k=>!cols.includes(k))||new Set(cols).size!==cols.length)throw new Error('CSV header requires instrumentKey,interval,date,open,high,low,close,volume');
  const at=(row,k)=>row[cols.indexOf(k)]?.trim();
  const seen=new Map();let invalid=0,duplicates=0;
  for(const row of rows){
    if(at(row,'instrumentkey')!==instrumentKey||at(row,'interval')!==interval)throw new Error('CSV identity or interval mismatch');
    const time=at(row,'date'), t=Date.parse(time);
    const date=interval==='1d'?time:(typeof time==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(time)&&validDay(time.slice(0,10))&&Number.isFinite(t)?new Date(t).toISOString():null);
    const timeValid=interval==='1d'?validDay(date)&&date<=new Date(now+19800000).toISOString().slice(0,10):date&&t<=now;
    const positive=k=>at(row,k)?Number(at(row,k)):NaN;
    const [open,high,low,close]=['open','high','low','close'].map(positive);
    const volume=at(row,'volume')===''?null:positive('volume');
    if(!timeValid||![open,high,low,close].every(n=>Number.isFinite(n)&&n>0)||low>Math.min(open,close)||high<Math.max(open,close)||low>high||
      (volume!==null&&(!Number.isFinite(volume)||volume<0))){invalid++;continue;}
    const bar={date,open,high,low,close,volume};
    if(seen.has(date)){if(JSON.stringify(seen.get(date))!==JSON.stringify(bar))throw new Error('Conflicting bars at '+date);duplicates++;}
    seen.set(date,bar);
  }
  const bars=[...seen.values()].sort((a,b)=>a.date.localeCompare(b.date));
  if(!bars.length)throw new Error('No valid equity bars');
  return {instrumentKey,interval,priceBasis,fileName,format:native?'NSE official bhavcopy (local file)':'Owner-authorized standardized CSV',importedAt:new Date(now).toISOString(),bars,
    quality:qualityOf(bars,{received:rows.length,invalid,duplicates,interval})};
}
