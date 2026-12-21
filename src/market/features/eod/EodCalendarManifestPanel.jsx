import React,{useMemo,useState} from 'react';
import {auditSessionRange,calendarSource} from './eodCalendar.js';
import {parseReceiptManifest,reconcileReceipts} from './eodManifest.js';
export function EodCalendarManifestPanel({venue,receipts,busy,onImport}){
  const [from,setFrom]=useState(''),[to,setTo]=useState(''),[manifest,setManifest]=useState([]),[status,setStatus]=useState('');
  const venueDates=receipts.filter(r=>r.venue===venue).map(r=>r.date).sort();
  const start=from||venueDates[0]||'',end=to||venueDates.at(-1)||'';
  const audit=useMemo(()=>{try{return {data:auditSessionRange(venue,start,end,receipts)};}catch(e){return {error:e.message};}},[venue,start,end,receipts]);
  const comparison=useMemo(()=>reconcileReceipts(manifest,receipts),[manifest,receipts]);
  const conflicts=receipts.filter(r=>r.venue===venue&&r.date>=start&&r.date<=end&&r.revisionPending);
  return <details><summary>Session coverage &amp; producer reconciliation</summary>
    <p>Calendar coverage: <a href={calendarSource} target="_blank" rel="noreferrer">NSE CM 2026 schedule</a> (including <a href="https://archives.nseindia.com/content/circulars/CMTR76941.pdf" target="_blank" rel="noreferrer">November 8 special session</a>). Other venues and years remain unqualified. A scheduled session is not proof a report exists.</p>
    <div className="market-data-controls"><label>Coverage from<input aria-label="Coverage from" type="date" value={start} onChange={e=>setFrom(e.target.value)}/></label><label>Coverage through<input aria-label="Coverage through" type="date" value={end} onChange={e=>setTo(e.target.value)}/></label></div>
    {audit.data?<><p role="status">{audit.data.present.length} imported · {audit.data.expected.length} scheduled · {audit.data.missing.length} missing scheduled reports · {audit.data.unknown.length} unqualified dates · {audit.data.unexpected.length} reports on closed dates</p>
    <p>{audit.data.missing.length?'Missing: '+audit.data.missing.join(', '):'No missing reports in qualified scheduled dates.'}</p>
    {audit.data.unexpected.length>0&&<p>Review unexpected reports: {audit.data.unexpected.join(', ')}</p>}</>:<p>{audit.error}</p>}
    {conflicts.length>0&&<p>Report revisions awaiting review · {conflicts.map(r=>r.date).join(', ')}</p>}
    <label>Producer manifest (JSON)<input aria-label="Producer manifest" type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>10*1024*1024)throw new Error('Manifest exceeds 10 MiB');const rows=parseReceiptManifest(JSON.parse(await f.text()));setManifest(rows);setStatus(rows.length+' manifest receipts loaded. Claims are unverified until matching original reports are imported.');}catch(error){setStatus(error.message+'; previous manifest retained.');}}}/></label>
    <p role="status">{status}</p>
    {manifest.length>0&&<><p>{comparison.filter(x=>x.state==='MATCHED').length} matched · {comparison.filter(x=>x.state==='MISSING').length} missing · {comparison.filter(x=>x.state==='CONFLICT').length} conflicting</p>
    <div className="portfolio-table-container"><table className="portfolio-table"><thead><tr><th>Venue/date</th><th>Claimed rows</th><th>Reconciliation</th></tr></thead><tbody>{comparison.map(r=><tr key={r.id}><td>{r.id}</td><td>{r.accepted}</td><td>{r.state==='MATCHED'?(r.originalCompared?'Original and decoded digests match':'Decoded digest matches') : r.state}</td></tr>)}</tbody></table></div>
    <label>Import manifest-matched reports<input aria-label="Import manifest-matched reports" type="file" multiple accept=".zip,.csv" disabled={busy||!venue} onChange={e=>{onImport([...e.target.files],manifest);e.target.value='';}}/></label></>}
  </details>;
}
