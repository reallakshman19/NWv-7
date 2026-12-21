import {AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL} from './mfapiHistoryFile.js';
import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {eodWorkerRequest,getSourceArchiveRevision,subscribeSourceArchive} from '../eod/eodWorkerClient.js';
import {validDay} from '../history/historyQuality.js';
import {usePortfolioMarketDay} from '../portfolio/usePortfolioMarketDay.js';
export default function LocalAmfiNavPanel({panelRef,selection}={}){
  const inFlight=useRef(false),[retainOriginal,setRetainOriginal]=useState(false);
  const [opened,setOpened]=useState(false);
  const revision=useSyncExternalStore(subscribeSourceArchive,getSourceArchiveRevision,getSourceArchiveRevision);
  const today=usePortfolioMarketDay(),[reports,setReports]=useState([]),[status,setStatus]=useState(''),
    [busy,setBusy]=useState(false),[code,setCode]=useState(''),[date,setDate]=useState(''),[result,setResult]=useState(null),[source,setSource]=useState(AMFI_NAVALL_LOCAL);
  async function run(action){if(inFlight.current)return;inFlight.current=true;setBusy(true);setStatus('');setResult(null);try{await action();}catch(e){setStatus(e.message);}finally{inFlight.current=false;setBusy(false);}}
  const list=async()=>setReports(await eodWorkerRequest({kind:'amfi-list'}));
  useEffect(()=>{
    if(selection){setSource(selection.source);setDate(selection.date);setResult(null);}
  },[selection]);
  useEffect(()=>{
    if(!opened)return;
    let current=true;
    eodWorkerRequest({kind:'amfi-list'}).then(rows=>{if(current)setReports(rows);},error=>{if(current)setStatus(error.message);});
    return()=>{current=false;};
  },[opened,revision]);
  async function recover(digest){
    const original=await eodWorkerRequest({kind:'amfi-original',digest});
    const url=URL.createObjectURL(new Blob([original.content],{type:'application/octet-stream'}));
    const a=document.createElement('a');a.href=url;a.download=original.fileName;a.hidden=true;document.body.append(a);a.click();a.remove();
    // Allow the browser download manager to consume the verified Blob even
    // when another tab was recently closed or the device is busy.
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    setStatus('Verified original local copy · SHA-256 '+original.digest);
  }
  return <details ref={panelRef} onToggle={e=>setOpened(e.currentTarget.open)}>
    <summary>Local AMFI daily NAV archive</summary>
    <p>Local original AMFI NAVAll or permitted MFapi scheme-history response. The source is kept distinct, and the exact scheme/date, NAV and ISINs remain on this device.</p>
    <label><input type="checkbox" checked={retainOriginal} disabled={busy} onChange={e=>setRetainOriginal(e.target.checked)}/> Keep original bytes locally for recovery on import</label>
    <p>Optional: save the verified original copy to your device, then reimport it to recover the archive. Stored original bytes can be removed separately without deleting verified NAV history. No uploads.</p>
    <label>Import original AMFI NAVAll <input aria-label="Import original AMFI NAVAll" type="file" accept=".txt,.csv" disabled={busy} onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';if(file)void run(async()=>{const r=await eodWorkerRequest({kind:'amfi-ingest',file,today,retainOriginal});
      setStatus(r.state+' · '+r.receipt.accepted+' dated positive NAVs · '+r.receipt.rejected+' rejected · '+r.receipt.duplicates+' duplicates');await list();});
    }}/></label>
    <label>Import original MFapi history JSON <input aria-label="Import original MFapi history JSON" type="file" accept=".json,application/json" disabled={busy} onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';if(file)void run(async()=>{const r=await eodWorkerRequest({kind:'amfi-ingest',file,today,source:MFAPI_HISTORY_LOCAL,retainOriginal});
      setStatus(r.state+' · '+r.receipt.accepted+' dated MFapi NAVs · '+r.receipt.rejected+' rejected');await list();});
    }}/></label>
    <div className="market-data-controls"><label>NAV report source<select aria-label="NAV report source" value={source} disabled={busy} onChange={e=>{setSource(e.target.value);setResult(null);setStatus('');}}><option value={AMFI_NAVALL_LOCAL}>AMFI original NAVAll</option><option value={MFAPI_HISTORY_LOCAL}>MFapi history response</option></select></label><label>Exact AMFI scheme code<input value={code} disabled={busy} onChange={e=>{setCode(e.target.value);setResult(null);setStatus('');}}/></label>
    <label>NAV observation date<input type="date" value={date} max={today} disabled={busy} onChange={e=>{setDate(e.target.value);setResult(null);setStatus('');}}/></label>
    <button type="button" disabled={busy||!code||!validDay(date)} onClick={()=>run(async()=>setResult({...await eodWorkerRequest({kind:'amfi-query',code,date,source}),revision}))}>Find local dated NAV</button></div>
    {result?.revision===revision&&<p role="status">{result.row.name} · {result.row.key} · {result.row.date} · ₹{result.row.navText} · {result.row.isins.join(' / ')||'ISIN unavailable (code only)'} · <span title={result.receipt.digest}>Original SHA-256 {result.receipt.digest.slice(0,16)}</span> · {result.receipt.source===MFAPI_HISTORY_LOCAL?'record':'row'} {result.row.sourceRow}{result.receipt.backupOnly?' · restored receipt (original needed for exact marks)':''}</p>}
    <p role="status">{status||reports.length+' local NAV reports'}</p>
    <button type="button" disabled={busy} onClick={()=>run(list)}>Refresh local receipts</button>
    <div className="portfolio-table-container"><table className="portfolio-table" aria-label="AMFI local source receipts"><thead><tr><th>Original file</th><th>Observation dates</th><th>Accepted / rejected</th><th>SHA-256</th><th>Actions</th></tr></thead><tbody>
    {reports.map(r=><tr key={r.digest}><td>{r.fileName}<small> · {r.source===MFAPI_HISTORY_LOCAL?'MFapi history':'AMFI NAVAll'}{r.backupOnly?' · restored canonical receipt':''}</small></td><td>{r.dates[0]} — {r.dates.at(-1)}</td><td>{r.accepted} / {r.rejected}</td><td title={r.digest}>{r.digest.slice(0,12)}</td><td>{r.originalRetained?<><small>Original copy stored (verified on download)</small> <button type="button" disabled={busy} onClick={()=>run(()=>recover(r.digest))}>Save verified original local copy</button> <button type="button" disabled={busy} onClick={()=>{if(window.confirm('Remove only the optional original bytes? Verified NAV history, receipt and your source file remain unchanged.'))void run(async()=>{await eodWorkerRequest({kind:'amfi-forget-original',digest:r.digest});await list();setStatus('Original local copy removed; NAV history and receipt retained.');});}}>Remove original copy only</button></>:<small>Original copy not retained; reimport to enable recovery.</small>} <button type="button" disabled={busy} onClick={()=>{if(window.confirm('Remove this local NAV report and its retained local copy? Your source file remains unchanged.'))void run(async()=>{await eodWorkerRequest({kind:'amfi-delete',digest:r.digest});await list();});}}>Remove local report</button></td></tr>)}
    </tbody></table></div>
  </details>;
}
