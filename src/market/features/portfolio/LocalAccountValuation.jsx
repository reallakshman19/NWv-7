import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {getSourceArchiveRevision,subscribeSourceArchive} from '../eod/eodWorkerClient.js';
import {positionKeyLabel} from './listingIdentity.js';
import {AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL} from '../nav/mfapiHistoryFile.js';
import {readLocalAccountValuation} from './localAccountValuation.js';

export function LocalAccountValuation({portfolio,events,day,today,requiresFundSource,formatCurrency}){
  const [source,setSource]=useState(''),[busy,setBusy]=useState(false),[result,setResult]=useState(null),[message,setMessage]=useState('');
  const request=useRef({generation:0,running:false});
  const tx=portfolio.transactions;
  const revision=useSyncExternalStore(subscribeSourceArchive,getSourceArchiveRevision,getSourceArchiveRevision);
  useEffect(()=>{
    const state=request.current;state.generation++;state.running=false;setBusy(false);setResult(null);setMessage('');
    return()=>{state.generation++;state.running=false;};
  },[tx,events,day,source,today,revision]);
  const current=result?.tx===tx&&result?.events===events&&result?.day===day&&result?.fundSource===source&&result.revision===revision?result:null;
  function cancel(){request.current.generation++;request.current.running=false;setBusy(false);setResult(null);setMessage('Local valuation review cancelled; saved account unchanged.');}
  async function calculate(){
    const state=request.current;if(state.running)return;
    const token=++state.generation;state.running=true;setBusy(true);setResult(null);setMessage('');
    try{
      const isCurrent=()=>state.generation===token&&revision===getSourceArchiveRevision();
      const value=await readLocalAccountValuation({transactions:tx,events,day,today,fundSource:source,shouldContinue:isCurrent});
      if(value&&isCurrent())setResult({...value,tx,events,revision,checkedAt:new Date().toISOString()});
    }catch(e){if(state.generation===token)setMessage(e.message);}
    finally{if(state.generation===token){state.running=false;setBusy(false);}}
  }
  return <section aria-label="Local source dated account valuation" className="portfolio-summary-card">
    <h4>Value account from exact local reports</h4>
    <p>Read-only calculation for {day}. Exchange holdings use their exact listing and date; fund holdings require an explicit report source. Missing or conflicting observations remain unavailable. Saved marks and transactions are not changed.</p>
    {requiresFundSource&&<label>Fund NAV source for account review<select aria-label="Fund NAV source for account review" value={source} onChange={e=>setSource(e.target.value)}><option value="">Choose source</option><option value={AMFI_NAVALL_LOCAL}>AMFI original NAVAll</option><option value={MFAPI_HISTORY_LOCAL}>MFapi local history</option></select></label>}
    <button type="button" className="portfolio-btn portfolio-btn-secondary" disabled={requiresFundSource&&!source||busy} onClick={calculate}>{busy?'Checking exact local observations…':'Calculate from local reports'}</button>
    {busy&&<button type="button" className="portfolio-btn portfolio-btn-secondary" onClick={cancel}>Cancel valuation review</button>}
    {message&&<p role="status">{message}</p>}
    {current&&<>
      <p role="status">{current.checks.filter(c=>c.receipt).length} of {current.checks.length} open holdings have exact source marks · {day}</p>
      <small>Local report review checked at {current.checkedAt}; not a live quote or a saved mark.</small>
      <p><strong>Local source account value: {formatCurrency(current.account.total)}</strong></p>
      <p>Cash: {formatCurrency(current.account.cash)} · FIFO realized: {formatCurrency(current.account.realized)} · dated unrealized: {formatCurrency(current.account.unrealized)}</p>
      <div className="portfolio-table-container" role="region" aria-label="Scrollable local account marks">
        <table className="portfolio-table" aria-label="Local source account marks"><thead><tr><th scope="col">Exact holding</th><th scope="col">Units / remaining FIFO basis</th><th scope="col">Observation and source</th><th scope="col">Value / unrealized</th></tr></thead>
          <tbody>{current.account.positions.filter(p=>p.units>0).map(p=>{const c=current.checks.find(x=>x.key===p.key);return <tr key={p.key}>
            <th scope="row">{positionKeyLabel(p.key)}</th><td>{p.units} / {formatCurrency(p.basis)}</td>
            <td>{c?.receipt?<>{c.receipt.price} · {c.receipt.date} · {c.receipt.kind} · record {c.receipt.sourceRow} · <span title={c.receipt.reportDigest}>SHA-256 {c.receipt.reportDigest.slice(0,16)}</span></>:c?.error||'Unavailable'}</td>
            <td>{formatCurrency(p.value)} / {formatCurrency(p.unrealized)}</td>
          </tr>;})}</tbody></table>
      </div>
      {current.account.warnings.map(w=><p key={w} role="note">{w}</p>)}
    </>}
  </section>;
}
