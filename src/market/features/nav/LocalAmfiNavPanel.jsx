import React,{useState} from 'react';
import {eodWorkerRequest} from '../eod/eodWorkerClient.js';
import {validDay} from '../history/historyQuality.js';
import {usePortfolioMarketDay} from '../portfolio/usePortfolioMarketDay.js';
export default function LocalAmfiNavPanel(){
  const today=usePortfolioMarketDay(),[reports,setReports]=useState([]),[status,setStatus]=useState(''),
    [busy,setBusy]=useState(false),[code,setCode]=useState(''),[date,setDate]=useState(''),[result,setResult]=useState(null);
  async function run(action){setBusy(true);setStatus('');setResult(null);try{await action();}catch(e){setStatus(e.message);}finally{setBusy(false);}}
  const list=async()=>setReports(await eodWorkerRequest({kind:'amfi-list'}));
  return <details onToggle={e=>{if(e.currentTarget.open)void run(list);}}>
    <summary>Local AMFI daily NAV archive</summary>
    <p>Import only owner-authorized original AMFI NAVAll files. Actual scheme/date, NAV and ISINs are retained on this device. No network acquisition or publication.</p>
    <label>Import original AMFI NAVAll <input aria-label="Import original AMFI NAVAll" type="file" accept=".txt,.csv" disabled={busy} onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';if(file)void run(async()=>{const r=await eodWorkerRequest({kind:'amfi-ingest',file,today});
      setStatus(r.state+' · '+r.receipt.accepted+' dated positive NAVs · '+r.receipt.rejected+' rejected · '+r.receipt.duplicates+' duplicates');await list();});
    }}/></label>
    <div className="market-data-controls"><label>Exact AMFI scheme code<input value={code} onChange={e=>{setCode(e.target.value);setResult(null);}}/></label>
    <label>NAV observation date<input type="date" value={date} max={today} onChange={e=>{setDate(e.target.value);setResult(null);}}/></label>
    <button type="button" disabled={busy||!code||!validDay(date)} onClick={()=>run(async()=>setResult(await eodWorkerRequest({kind:'amfi-query',code,date})))}>Find local dated NAV</button></div>
    {result&&<p role="status">{result.row.name} · {result.row.key} · {result.row.date} · ₹{result.row.navText} · {result.row.isins.join(' / ')||'ISIN unavailable (code only)'} · <span title={result.receipt.digest}>Original SHA-256 {result.receipt.digest.slice(0,16)}</span> · row {result.row.sourceRow}</p>}
    <p role="status">{status||reports.length+' local AMFI reports'}</p>
    <div className="portfolio-table-container"><table className="portfolio-table" aria-label="AMFI local source receipts"><thead><tr><th>Original file</th><th>Observation dates</th><th>Accepted / rejected</th><th>SHA-256</th><th>Actions</th></tr></thead><tbody>
    {reports.map(r=><tr key={r.digest}><td>{r.fileName}</td><td>{r.dates[0]} — {r.dates.at(-1)}</td><td>{r.accepted} / {r.rejected}</td><td title={r.digest}>{r.digest.slice(0,12)}</td><td><button type="button" disabled={busy} onClick={()=>{if(window.confirm('Remove this local NAV report? Original file remains unchanged.'))void run(async()=>{await eodWorkerRequest({kind:'amfi-delete',digest:r.digest});await list();});}}>Remove local report</button></td></tr>)}
    </tbody></table></div>
  </details>;
}
