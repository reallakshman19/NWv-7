import {runHistoryWorker} from './historyWorkerClient.js';
import React,{useEffect,useState} from 'react';
import { HISTORY_INTERVALS,PRICE_BASES } from './historyQuality.js';
import { readHistories,writeHistory,deleteHistory } from './historyStore.js';
import {HistoryPriceChart} from './HistoryPriceChart.jsx';
import { HistoryBarsTable } from './HistoryBarsTable.jsx';
import { ResearchIndicatorsPanel } from './ResearchIndicatorsPanel.jsx';

export default function HistoryResearchPanel(){
  const [key,setKey]=useState(''),[interval,setInterval]=useState(''),[basis,setBasis]=useState('');
  const [series,setSeries]=useState([]),[active,setActive]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[replace,setReplace]=useState(false);
  useEffect(()=>{readHistories().then(setSeries,e=>setMessage(e.message));},[]);
  async function load(files){
    if(!files.length)return;
    setBusy(true);setMessage('');
    try{
      if(files.reduce((sum,file)=>sum+file.size,0)>40*1024*1024)throw new Error('Choose CSV files totaling less than 40 MiB');
      const result=await runHistoryWorker({kind:'import',csv:await Promise.all(files.map(file=>file.text())),options:{instrumentKey:key.trim().toUpperCase(),interval,priceBasis:basis,fileName:files.map(file=>file.name).join(", ")}});
      // Replacement is explicit. If the store rejects the file, the previous series is retained.
      const id=[result.instrumentKey,result.interval,result.priceBasis].join('|');
      const stored=await readHistories();
      if(stored.some(s=>s.id===id)&&!replace)throw new Error('A series already exists. Select explicit replacement to replace the saved series.');
      await writeHistory(result);setSeries(await readHistories());setActive({...result,id});
      setMessage('Saved authorized history locally.');
    }catch(error){setMessage(error.message);}
    finally{setBusy(false);}
  }
  return <details><summary>Equity history &amp; indicators (local CSV)</summary>
    <p>Use only files you are authorized to analyze. Required header: instrumentKey,interval,date,open,high,low,close,volume. Daily dates: YYYY-MM-DD; intraday timestamps require UTC or explicit timezone offset. Blank volume is unknown. Native official NSE equity bhavcopy CSVs (extracted ZIP) can also be selected together: NSE key, daily interval, unadjusted basis. No live quote is implied. <a href="https://www.nseindia.com/all-reports" target="_blank" rel="noreferrer">Official NSE reports</a>.</p>
    <div className="market-data-controls"><label>Instrument key<input value={key} onChange={e=>setKey(e.target.value)} placeholder="NSE:SYMBOL or BSE:code"/></label>
      <label>Interval<select aria-label="Interval" value={interval} onChange={e=>setInterval(e.target.value)}><option value="">Select</option>{HISTORY_INTERVALS.map(v=><option key={v}>{v}</option>)}</select></label>
      <label>Price basis<select aria-label="Price basis" value={basis} onChange={e=>setBasis(e.target.value)}><option value="">Select</option>{PRICE_BASES.map(v=><option key={v}>{v}</option>)}</select></label>
      <label><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/> Replace matching local series</label>
      <label>Import authorized OHLCV CSV<input type="file" multiple accept=".csv,text/csv" disabled={busy} onChange={e=>{load([...e.target.files]);e.target.value='';}}/></label></div>
    {message&&<p role="status">{message}</p>}
    <label>Saved series<select aria-label="Saved series" value={active?.id??''} onChange={e=>setActive(series.find(s=>s.id===e.target.value)??null)}><option value="">Choose saved series</option>{series.map(s=><option key={s.id} value={s.id}>{s.instrumentKey} · {s.interval} · {s.priceBasis}</option>)}</select></label>
    {active&&<><p>{active.format} · {active.fileName} · imported {active.importedAt}</p><button type="button" onClick={async()=>{try{await deleteHistory(active.id);setSeries(await readHistories());setActive(null);setMessage('Local series removed; original file unaffected.');}catch(e){setMessage(e.message);}}}>Remove selected local series</button>
      <HistoryPriceChart bars={active.bars} interval={active.interval}/>
      <HistoryBarsTable bars={active.bars}/>
      <ResearchIndicatorsPanel bars={active.bars} quality={active.quality} interval={active.interval} priceBasis={active.priceBasis}/></>}
  </details>;
}
