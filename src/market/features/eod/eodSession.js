import {auditSessionRange} from './eodCalendar.js';
import {parseCatalogueCsv} from '../catalog/instrumentMaster.js';
import {validDay,qualityOf} from '../history/historyQuality.js';
import {canonicalInstrumentKey} from '../../contracts/instrumentIdentity.js';
const headers=['traddt','bizdt','sgmt','src','fininstrmtp','fininstrmid','isin','tckrsymb','sctysrs','fininstrmnm','opnpric','hghpric','lwpric','clspric','prvsclsgpric','ttltradgvol'];
const aliasKey=(venue,symbol)=>canonicalInstrumentKey(venue,symbol);
const num=s=>s===''?null:Number(s);
export const FINAL_CASH_PROFILE='UDIFF_CM_FINAL';
const finalReportName=/^BhavCopy_(NSE|BSE)_CM_0_0_0_(\d{8})_F_0000\.csv$/i;

export function parseEodSession(decoded,{venue,today=new Date(Date.now()+19800000).toISOString().slice(0,10),importedAt=new Date().toISOString()}){
  if(!['NSE','BSE'].includes(venue))throw new Error('Select the report exchange');
  const [header,...data]=parseCatalogueCsv(decoded.text.replace(/^\uFEFF/,''));
  const cols=header?.map(s=>s.trim().toLowerCase())??[];
  if(headers.some(s=>!cols.includes(s))||new Set(cols).size!==cols.length)throw new Error('Missing or duplicate UDiFF report columns');
  const indices=Object.fromEntries(headers.map(s=>[s,cols.indexOf(s)]));
  const get=(row,key)=>row[indices[key]]?.trim()??'';
  let date=null,invalid=0,excluded=0,duplicates=0;
  const found=new Map(),reasons={};
  const reject=reason=>{invalid++;reasons[reason]=(reasons[reason]??0)+1;};
  for(const [rowIndex,row] of data.entries()){
    const day=get(row,'traddt');
    if(!validDay(day)||day>today||get(row,'bizdt')!==day||get(row,'src')!==venue||get(row,'sgmt')!=='CM')throw new Error('Report date, segment or venue mismatch');
    if(date&&date!==day)throw new Error('A session file must contain exactly one date');
    date=day;
    // NSE standard equity series only; BSE group remains exact. STK cash
    // reporting does not by itself distinguish common shares, ETFs or funds.
    const kind=get(row,'fininstrmtp'),series=get(row,'sctysrs');
    if(kind!=='STK'||venue==='NSE'&&series!=='EQ'){excluded++;continue;}
    const securityId=get(row,'fininstrmid'),isin=get(row,'isin'),ticker=get(row,'tckrsymb'),name=get(row,'fininstrmnm');
    const key=aliasKey(venue,venue==='BSE'?securityId:ticker);
    if(!key||!/^\d+$/.test(securityId)||!(/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/).test(isin)||!series||!name){reject('INVALID_IDENTITY');continue;}
    const [open,high,low,close,previousClose,volume]=['opnpric','hghpric','lwpric','clspric','prvsclsgpric','ttltradgvol'].map(c=>num(get(row,c)));
    if(![open,high,low,close].every(v=>Number.isFinite(v)&&v>0)||low>Math.min(open,close)||high<Math.max(open,close)||low>high||
      volume!==null&&(!Number.isSafeInteger(volume)||volume<0)||previousClose!==null&&(!Number.isFinite(previousClose)||previousClose<=0)){reject('INVALID_OHLCV');continue;}
    const id=[key,series,securityId,isin].join('|');
    const record={id,key,series,securityId,isin,ticker,name,date,open,high,low,close,previousClose,volume};
    if(found.has(id)){
      if(JSON.stringify({...found.get(id),sourceRow:undefined})!==JSON.stringify(record))throw new Error('Conflicting observation for '+key+' '+date);
      duplicates++;continue;
    }
    found.set(id,{...record,sourceRow:rowIndex+2});
  }
  if(!date||!found.size)throw new Error('No eligible valid cash equity observations in report');
  const named=finalReportName.exec(decoded.inner??'');
  const outer=decoded.fileName?.replace(/\.zip$/i,'');
  if(!named||outer?.toLowerCase()!==decoded.inner.toLowerCase())throw new Error('Expected the exchange UDiFF final cash report name on the file and its CSV member');
  if(named[1].toUpperCase()!==venue||named[2]!==date.replace(/-/g,''))throw new Error('Report filename and content disagree');
  return {id:venue+'|'+date,venue,date,profile:FINAL_CASH_PROFILE,importedAt,digest:decoded.digest,archiveDigest:decoded.archiveDigest,archiveBytes:decoded.archiveBytes,decodedBytes:decoded.decodedBytes,fileName:decoded.fileName,inner:decoded.inner,received:data.length,
    accepted:found.size,invalid,excluded,duplicates,reasons,rows:[...found.values()]};
}
export function receiptOf(session){const receipt={...session};delete receipt.rows;return receipt;}
export function intakeDecision(previous,incoming){
  if(!previous)return {state:'SAVED',receipt:receiptOf(incoming)};
  if(previous.archiveDigest===incoming.archiveDigest&&previous.archiveDigest&&previous.archiveBytes===incoming.archiveBytes&&
      previous.digest===incoming.digest&&previous.decodedBytes===incoming.decodedBytes)return {state:'IDENTICAL',receipt:previous};
  if(previous.profile===FINAL_CASH_PROFILE&&previous.digest===incoming.digest&&previous.canonicalSha256&&
      previous.canonicalSha256===incoming.canonicalSha256)return {state:'REPACKAGED',receipt:previous,incoming:receiptOf(incoming)};
  return {state:'CONFLICT',receipt:previous,incoming:receiptOf(incoming)};
}
export function collectIdentitySeries(sessions,key){
  const candidates=new Map();
  for(const session of sessions)for(const row of session.rows)if(row.key===key){
    if(!candidates.has(row.id))candidates.set(row.id,{id:row.id,key:row.key,series:row.series,ticker:row.ticker,name:row.name,isin:row.isin,securityId:row.securityId,bars:[]});
    candidates.get(row.id).bars.push(row);
  }
  return [...candidates.values()].map(item=>{
    const bars=item.bars.sort((a,b)=>a.date.localeCompare(b.date));
    const allDates=new Set(sessions.filter(s=>s.venue===key.split(':')[0]).map(s=>s.date)),observed=new Set(bars.map(b=>b.date));
    const missing=[...allDates].filter(d=>d>=bars[0].date&&d<=bars.at(-1).date&&!observed.has(d)).sort();
    const discontinuities=[];
    for(let i=1;i<bars.length;i++){
      const prev=bars[i-1],next=bars[i], intervening=[...allDates].some(d=>d>prev.date&&d<next.date);
      if(!intervening&&next.previousClose!==null&&Math.abs(next.previousClose-prev.close)>1e-8)discontinuities.push({date:next.date,priorClose:prev.close,reportedPreviousClose:next.previousClose});
    }
    const coverage=auditSessionRange(key.split(':')[0],bars[0].date,bars.at(-1).date,sessions);
    return {...item,bars,missing,discontinuities,scheduledReportGaps:coverage.missing,calendarUnknownDays:coverage.unknown.length,quality:qualityOf(bars,{received:bars.length,duplicates:0,invalid:0,interval:'1d'})};
  });
}
