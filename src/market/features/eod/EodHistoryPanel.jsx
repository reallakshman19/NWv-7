import React,{useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {eodWorkerRequest,getSourceArchiveRevision,openExchangeReports,subscribeSourceArchive} from './eodWorkerClient.js';
import {FINAL_CASH_PROFILE} from './eodSession.js';
import {updateMaster} from '../catalog/catalogStore.js';
import {validDay,qualityOf} from '../history/historyQuality.js';
import {HistoryPriceChart} from '../history/HistoryPriceChart.jsx';
import {HistoryBarsTable} from '../history/HistoryBarsTable.jsx';
import {ResearchIndicatorsPanel} from '../history/ResearchIndicatorsPanel.jsx';
import {EodResearchActions,ExactWatchlist} from './EodResearchActions.jsx';
import {auditSessionRange} from './eodCalendar.js';
import {EodCalendarManifestPanel} from './EodCalendarManifestPanel.jsx';
import {EodRevisionReview} from './EodRevisionReview.jsx';
import {parsePortfolioInstrumentKey} from '../../contracts/instrumentIdentity.js';

export default function EodHistoryPanel({panelRef,selection}={}){
  const [indexStatus,setIndexStatus]=useState(null),[indexRetry,setIndexRetry]=useState(0);
  const [opened,setOpened]=useState(false),[venue,setVenue]=useState(''),[date,setDate]=useState('');
  const [receipts,setReceipts]=useState([]),[results,setResults]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [query,setQuery]=useState(''),[found,setFound]=useState(null),[selected,setSelected]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
  const archiveRevision=useSyncExternalStore(subscribeSourceArchive,getSourceArchiveRevision,getSourceArchiveRevision);
  const candidates=found?.revision===archiveRevision?found.rows:[];
  const [remove,setRemove]=useState(''),[moveThreshold,setMoveThreshold]=useState(20);
  const [adjustment,setAdjustment]=useState(null);
  useEffect(()=>{
    if(selection){setVenue(selection.venue);setDate(selection.date);}
  },[selection]);
  const active=candidates.find(c=>c.id===selected);
  const bars=useMemo(()=>(adjustment?.id===active?.id?adjustment?.bars:active?.bars)?.filter(b=>(!from||b.date>=from)&&(!to||b.date<=to))??[],[active,adjustment,from,to]);
  const largeMoves=useMemo(()=>!Number.isFinite(moveThreshold)||moveThreshold<=0?[]:bars.slice(1).map((b,i)=>({date:b.date,change:100*(b.close/bars[i].close-1)})).filter(r=>Math.abs(r.change)>=moveThreshold),[bars,moveThreshold]);
  const quality=useMemo(()=>{
    const base=qualityOf(bars,{received:bars.length,invalid:0,duplicates:0,interval:'1d'});
    if(!bars.length||!active)return base;
    const coverage=auditSessionRange(active.key.split(':')[0],bars[0].date,bars.at(-1).date,bars.map(b=>({...b,venue:active.key.split(':')[0]})));
    return {...base,scheduledMissing:coverage.missing.length,calendarUnknownDays:coverage.unknown.length};
  },[bars,active]);
  useEffect(()=>{
    if(!opened)return;
    let cancelled=false,timer;
    const check=()=>eodWorkerRequest({kind:'index-status'}).then(s=>{
      if(cancelled)return;setIndexStatus(s);if(s.running)timer=setTimeout(check,1000);
    },e=>{if(!cancelled)setMessage(e.message);});
    eodWorkerRequest({kind:'list'}).then(r=>{if(!cancelled){setReceipts(r);check();}},e=>{if(!cancelled)setMessage(e.message);});
    return()=>{cancelled=true;clearTimeout(timer);};
  },[opened,receipts.length,indexRetry,archiveRevision]);
  async function load(files,manifest=null){
    if(!files.length)return;
    setBusy(true);setResults([]);setMessage('Reading authorized local reports…');
    try{
      const items=await openExchangeReports(files,venue,(n,total)=>setMessage(`Processed ${n}/${total} reports`),manifest);
      setResults(items);setReceipts(await eodWorkerRequest({kind:'list'}));
      setMessage(`${items.filter(r=>r.state==='SAVED').length} new sessions · ${items.filter(r=>r.state==='REVERIFIED').length} reverified · ${items.filter(r=>r.state==='IDENTICAL').length} identical · ${items.filter(r=>r.state==='REPACKAGED').length} alternate packages · ${items.filter(r=>r.state==='CONFLICT').length} revisions to review · ${items.filter(r=>r.state==='RETAINED').length} rejected`);
      setFound(null);setSelected('');
    }catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }
  async function find(watch=null){
    const key=(watch?.key??query).trim().toUpperCase(),parsed=parsePortfolioInstrumentKey(key);
    if(!parsed||parsed.type!=='EQUITY'||parsed.exchange==='BSE'&&!/^\d+$/.test(parsed.symbol)){setMessage('Enter NSE:SYMBOL or BSE:numeric security code');return;}
    setBusy(true);setFound(null);setSelected('');
    try{const data=await eodWorkerRequest({kind:'query',key});if(archiveRevision!==getSourceArchiveRevision())return;setFound({rows:data,revision:archiveRevision});setAdjustment(null);if(watch?data.some(x=>x.id===watch.id):data.length===1){setSelected(watch?.id??data[0].id);setFrom('');setTo('');}setMessage(watch&&!data.some(x=>x.id===watch.id)?'That exact watched identity is no longer observed; no substitution.':data.length?`${data.length} exact listing/series identity candidates`:'No saved session contains this exact key.');}
    catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  async function publishIdentity(){
    if(!venue){setMessage('Select an exchange first');return;}
    setBusy(true);
    try{
      const result=await eodWorkerRequest({kind:'observed',venue});
      const batch=await updateMaster({kind:'observed',venue,rows:result.rows,fileName:result.receipt.fileName,reportDigest:result.receipt.digest,checkedAt:new Date().toISOString()});
      setMessage(`${batch.batch.records.length} observed ${venue} identities submitted to local catalogue · report date ${result.receipt.date}. No active universe inferred.`);
    }catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  const reportDate=validDay(date)&&date<=new Date(Date.now()+19800000).toISOString().slice(0,10)?date.replace(/-/g,''):null;
  return <details ref={panelRef} onToggle={e=>setOpened(e.currentTarget.open)}><summary>Local daily report database (ZIP / CSV)</summary>
    <p>Import exchange reports you are authorized to retain. Keep the exchange’s original UDiFF final cash report name. Changed versions are retained locally for review.</p>
    <div className="market-data-controls">
      <label>Report exchange<select aria-label="Report exchange" value={venue} onChange={e=>setVenue(e.target.value)}><option value="">Select exchange</option><option>NSE</option><option>BSE</option></select></label>
      <label>Download report date<input aria-label="Download report date" type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
      {reportDate&&venue==='NSE'&&<a href={`https://archives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_${reportDate}_F_0000.csv.zip`} target="_blank" rel="noreferrer">Download dated NSE report</a>}
      {reportDate&&venue==='BSE'&&<a href={`https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_${reportDate}_F_0000.CSV`} target="_blank" rel="noreferrer">Download dated BSE report</a>}
      <label>Import dated reports<input aria-label="Import dated reports" type="file" multiple accept=".zip,.csv" disabled={busy} onChange={e=>{load([...e.target.files]);e.target.value='';}}/></label>
      <button type="button" disabled={busy} onClick={publishIdentity}>Add latest report identities to catalogue</button>
    </div>
    {message&&<p role="status">{message}</p>}
    {results.length>0&&<details><summary>Batch receipt details ({results.length})</summary>{results.map((r,i)=><p key={i}>{r.receipt?.date??r.fileName} · {r.state} · {(r.incoming??r.receipt)?.accepted??0} eligible rows · {r.error||(r.incoming??r.receipt)?.archiveDigest?.slice(0,16)}{r.state==='CONFLICT'?' · use Persistent source receipts to review the retained version.':''}</p>)}</details>}
    <p>{receipts.length} locally saved venue/session reports · {receipts.reduce((n,r)=>n+r.accepted,0).toLocaleString('en-IN')} observations. Latest report {receipts[0]?.date??'—'} (not live).</p>
    {indexStatus&&<div aria-label="Local history index"><p>{indexStatus.ready}/{indexStatus.total} sessions indexed · {indexStatus.running?'Indexing in background':indexStatus.ready===indexStatus.total&&indexStatus.available?'Indexed history ready':'Canonical scan available for unindexed sessions'}.</p>{indexStatus.warning&&<p role="note">{indexStatus.warning}</p>}
      {(!indexStatus.available||indexStatus.ready<indexStatus.total)&&!indexStatus.running&&<button type="button" onClick={async()=>{try{setIndexStatus(await eodWorkerRequest({kind:'index-retry'}));setIndexRetry(x=>x+1);}catch(e){setMessage(e.message);}}}>Retry local index</button>}</div>}
    <EodCalendarManifestPanel venue={venue} receipts={receipts} busy={busy} onImport={load}/>
    <details><summary>Persistent source receipts</summary><div className="portfolio-table-container"><table className="portfolio-table" aria-label="Session receipts"><thead><tr><th>Venue</th><th>Report date</th><th>Rows</th><th>Invalid</th><th>Decoded SHA-256</th><th>Canonical integrity</th><th>Imported at</th></tr></thead><tbody>{receipts.map(r=><tr key={r.id}><td>{r.venue}</td><td>{r.date}</td><td>{r.accepted}</td><td>{r.invalid}</td><td title={r.digest}>{r.digest.slice(0,16)}</td><td title={r.archiveDigest?'Archive SHA-256: '+r.archiveDigest:undefined}>{r.revisionPending?'Conflict · review versions':r.backupOnly?'Restored canonical report · original needed':r.profile===FINAL_CASH_PROFILE&&r.canonicalSha256?'Final profile · '+r.canonicalSha256.slice(0,12):'Legacy receipt · final profile unverified'}</td><td>{r.importedAt}</td></tr>)}</tbody></table></div>
      {receipts.filter(r=>r.revisions?.length).map(r=><EodRevisionReview key={r.id+'|'+r.archiveDigest+'|'+r.revisions.map(v=>v.state+v.id).join('|')} receipt={r} busy={busy} onResolved={()=>setMessage('Report decision recorded locally. Previous versions retained.')} onError={setMessage}/>)}
      <label>Delete a local session<select aria-label="Delete a local session" value={remove} onChange={e=>setRemove(e.target.value)}><option value="">Choose session</option>{receipts.map(r=><option key={r.id} value={r.id}>{r.venue} · {r.date}</option>)}</select></label>
      <button type="button" disabled={!remove||busy} onClick={async()=>{try{setReceipts(await eodWorkerRequest({kind:'delete',id:remove}));setRemove('');setFound(null);setSelected('');setMessage('Local session and its retained revisions removed.');}catch(e){setMessage(e.message);}}}>Delete selected session and revisions</button>
    </details>
    <div className="market-data-controls"><label>Research exact instrument<input aria-label="Research exact instrument" value={query} onChange={e=>setQuery(e.target.value)} placeholder="NSE:SYMBOL or BSE:code"/></label><button disabled={busy} type="button" onClick={()=>find()}>Load observed daily history</button></div>
    {candidates.length>0&&<label>Exact listing<select aria-label="Exact listing" value={selected} onChange={e=>{setSelected(e.target.value);setAdjustment(null);setFrom('');setTo('');}}><option value="">Choose exact listing</option>{candidates.map(c=><option key={c.id} value={c.id}>{c.key} · {c.series} · {c.isin} · {c.bars.length} bars</option>)}</select></label>}
    <ExactWatchlist active={active} onSelect={w=>{setQuery(w.key);find(w);}}/>
    {active&&<><p>{active.name} · {active.isin} · {active.securityId} · raw unadjusted cash report; classification verified separately.</p>
      {receipts.some(r=>r.venue===active.key.split(':')[0]&&(r.revisionPending||r.backupOnly||r.profile!==FINAL_CASH_PROFILE))&&<p role="note">This history can include restored, last retained or legacy observations. Review flagged dates in Persistent source receipts.</p>}
      <p>{active.missing.length} dates absent from imported venue sessions between first and last observation; {active.discontinuities.length} previous-close discontinuities; {active.scheduledReportGaps.length} missing scheduled whole reports in the listing span. These may indicate corporate actions or missing sessions, not confirmed adjustments.</p>
      {active.discontinuities.map(d=><p key={d.date}>{d.date}: prior close {d.priorClose}; report previous close {d.reportedPreviousClose}. Review official action evidence.</p>)}
      <div className="market-data-controls"><label>From date<input aria-label="History from date" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>To date<input aria-label="History to date" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
      <EodResearchActions key={active.id} listing={active} onAdjusted={b=>setAdjustment(b?{id:active.id,bars:b}:null)}/>
      <label>Price movement review (%)<input aria-label="Raw price movement review (%)" type="number" min="0.1" value={moveThreshold} onChange={e=>setMoveThreshold(Number(e.target.value))}/></label>
      <p>{largeMoves.length} observed close-to-close moves at or above the chosen absolute threshold. Review the original reports and official actions; not a trading signal.</p>{largeMoves.map(r=><p key={r.date}>{r.date} · {r.change.toFixed(2)}%</p>)}
      {adjustment?.id===active.id&&<p role="status">Adjusted analytical OHLC and share-equivalent volume in chart, table and indicators; previous close remains report value.</p>}
      {bars.length>0?<><HistoryPriceChart bars={bars} adjusted={adjustment?.id===active.id}/><HistoryBarsTable bars={bars} adjusted={adjustment?.id===active.id}/><ResearchIndicatorsPanel bars={bars} quality={quality} interval="1d" priceBasis={adjustment?.id===active.id?'explicit share-action adjusted':'unadjusted report'}/></>:<p>No bars in selected dates.</p>}</>}
  </details>;
}
