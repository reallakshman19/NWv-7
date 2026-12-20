import React,{useEffect,useState} from 'react';
import {computeResearchIndicators} from './researchIndicators.js';
function display(n){return Number.isFinite(n)?n.toLocaleString('en-IN',{maximumFractionDigits:5}):'Unavailable';}
export function runHistoryWorker(data){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./research.worker.js',import.meta.url),{type:'module'});
    const timer=setTimeout(()=>{worker.terminate();reject(new Error('Research worker timed out'));},30000);
    const finish=()=>{clearTimeout(timer);worker.terminate();};
    worker.onmessage=({data:reply})=>{finish();reply.ok?resolve(reply.result):reject(new Error(reply.error));};
    worker.onerror=()=>{finish();reject(new Error('Research worker failed'));};
    worker.postMessage(data);
  });
}
export function ResearchIndicatorsPanel({bars,quality,interval,priceBasis,nav=false}){
  const [period,setPeriod]=useState(14),[fast,setFast]=useState(12),[slow,setSlow]=useState(26),[signal,setSignal]=useState(9);
  const [receipt,setReceipt]=useState(null);
  const current=receipt?.bars===bars&&receipt.period===period&&receipt.fast===fast&&receipt.slow===slow&&receipt.signal===signal&&receipt.interval===interval?receipt:null;
  const out=current?.result,error=current?.error,calculationMode=current?.mode;
  useEffect(()=>{
    let cancelled=false;
    const settings={period,fast,slow,signal,interval};
    const calculation=()=>runHistoryWorker({kind:'calculate',bars,settings}).then(result=>({result,mode:'Research worker'})).catch(error=>{
      if(bars.length>10000)throw error;
      return {result:computeResearchIndicators(bars,settings),mode:'Local calculation fallback (research worker unavailable)'};
    });
    calculation().then(({result,mode})=>{if(!cancelled)setReceipt({bars,...settings,result,mode});},e=>{if(!cancelled)setReceipt({bars,...settings,error:e.message});});
    return()=>{cancelled=true;};
  },[bars,period,fast,slow,signal,interval]);
  const metrics=[['SMA','sma'],['EMA','ema'],['Wilder RSI','rsi'],['MACD','macd'],['MACD signal','macdSignal'],['MACD histogram','macdHistogram'],
    ['Wilder ATR','atr'],['Session VWAP approximation (UTC date)','vwapApprox'],['Relative bar volume','relativeVolume'],['Observed price change (%)','observedReturn'],['Maximum observed drawdown (%)','maximumDrawdown']];
  return <section aria-label="Historical research">
    <h3>Historical research</h3>
    <p>{nav?'Reported NAV observations (app stores NAV to four decimals), not intraday prices; price change excludes distributions.':`Authorized local ${interval} bars · price basis: ${priceBasis}. Corporate actions and exchange sessions are not independently verified.`}</p>
    <p>{quality.accepted} observations · {quality.first||'—'} to {quality.last||'—'} · {quality.invalid} rejected · {quality.duplicates} duplicate · {quality.scheduledMissing==null?quality.weekdayGaps+' possible weekday gaps':quality.scheduledMissing+' missing scheduled sessions · '+quality.calendarUnknownDays+' unqualified calendar dates'} · {quality.unevenIntervals} irregular intervals · {quality.volumeBars} with volume.</p>
    <p>Calculated on available observations without gap filling. Holidays, missing bars and adjustments may affect results; not an execution signal.</p>
    <div className="market-data-controls">{[['Period',period,setPeriod],['MACD fast',fast,setFast],['MACD slow',slow,setSlow],['MACD signal',signal,setSignal]].map(([label,value,set])=><label key={label}>{label}<input type="number" min="2" max="1000" value={value} onChange={e=>set(Number(e.target.value))}/></label>)}</div>
    {out&&<p>{calculationMode}</p>}
    {error?<p role="alert">{error}</p>:out?<dl className="market-research-metrics">{metrics.map(([label,key])=><div key={key}><dt>{label}</dt><dd>{display(out[key])}</dd></div>)}</dl>:<p role="status">Calculating from observations…</p>}
  </section>;
}
