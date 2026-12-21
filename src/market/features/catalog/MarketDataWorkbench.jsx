import React,{useMemo,useState} from 'react';
import { useInstrumentMaster, searchInstrumentMaster, updateMaster, clearMaster } from './catalogStore.js';
import { refreshMarketReferences,summarizeMarketReferenceRefresh } from '../../services/marketReferenceRefresh.js';
import './catalog.css';
import HistoryResearchPanel from '../history/HistoryResearchPanel.jsx';
import {CatalogSourceInventoryPanel} from './CatalogSourceInventoryPanel.jsx';
import {CatalogCoveragePanel} from './CatalogCoveragePanel.jsx';
import ReferenceSchedulePanel from './ReferenceSchedulePanel.jsx';

const Research=React.memo(HistoryResearchPanel),ReferenceSchedule=React.memo(ReferenceSchedulePanel),Coverage=React.memo(CatalogCoveragePanel);

export default function MarketDataWorkbench({onNavigate,initiallyOpen=false}) {
  const {master,warning,loaded}=useInstrumentMaster();
  const [query,setQuery]=useState(''),[type,setType]=useState(''),[venue,setVenue]=useState('NSE');
  const [searchVenue,setSearchVenue]=useState(''),[assetClass,setAssetClass]=useState('');
  const [limit,setLimit]=useState(1000),[offset,setOffset]=useState(0),[timeout,setTimeoutMs]=useState(15000),[pages,setPages]=useState(1);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[result,setResult]=useState(null);
  const [funds,setFunds]=useState(true),[fx,setFx]=useState(true),[checking,setChecking]=useState(false);
  const [confirmClear,setConfirmClear]=useState(false),[changesOpen,setChangesOpen]=useState(false);
  const rows=useMemo(()=>searchInstrumentMaster(query,{type:type||undefined,venue:searchVenue||undefined,assetClass:assetClass||undefined,limit:30},master),[master,query,type,searchVenue,assetClass]);
  const counts=useMemo(()=>master.records.reduce((a,r)=>{a[r.type]++;return a;},{FUND:0,EQUITY:0}),[master]);
  const byKey=useMemo(()=>{
    const map=new Map(); for(const r of master.records)map.set(r.key,(map.get(r.key)??0)+1);return map;
  },[master]);
  const conflictIds=useMemo(()=>new Set(master.conflicts.map(c=>c.id)),[master]);
  async function acquire(data) {
    setBusy(true);setMessage('');
    try {
      let received=0,rejected=0, nextOffset=data.offset;
      const count=data.kind==='page'?pages:1;
      if (!Number.isInteger(count)||count<1||count>20)throw new Error('Choose 1 to 20 pages');
      for(let i=0;i<count;i++){
        const result=await updateMaster(data.kind==='page'?{...data,offset:nextOffset}:data);
        received+=result.batch.received;rejected+=result.batch.rejected.length;
        if(data.kind==='page'){nextOffset+=result.batch.received;setOffset(nextOffset);if(result.batch.received<data.limit)break;}
      }
      setMessage(`${received} source rows received; ${rejected} invalid rows. Check identity conflicts below.`);
    }catch(error){setMessage(error.message+' — existing catalogue retained.');}
    finally{setBusy(false);}
  }
  async function refresh() {
    setChecking(true);
    try{setResult(await refreshMarketReferences({includeFunds:funds,includeFx:fx}));}
    catch(error){setMessage(error.message);}
    finally{setChecking(false);}
  }
  function open(row) {
    if(row.type==='FUND')onNavigate('funds',{key:row.key});
    else if(row.venue==='NSE')onNavigate('equity',{key:row.key});
  }
  return <details className="market-workspace__panel market-data-workbench" open={initiallyOpen||undefined}>
    <summary>Instrument database &amp; refresh <span>{loaded?`${counts.EQUITY} equity listings · ${counts.FUND} fund schemes`:'Loading local catalogue…'}</span></summary>
    <p>Personal, device-local catalogue. Identifiers are not prices; listing and scheme activity are not certified. No restricted quote publication.</p>
    <div className="market-data-controls">
      <label>Search instruments<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name, ISIN, symbol or scheme code" /></label>
      <label>Asset type<select aria-label="Asset type" value={type} onChange={e=>setType(e.target.value)}><option value="">All</option><option value="EQUITY">Equities</option><option value="FUND">Funds</option></select></label>
      <label>Search venue<select aria-label="Search venue" value={searchVenue} onChange={e=>setSearchVenue(e.target.value)}><option value="">All venues</option><option>NSE</option><option>BSE</option><option>AMFI</option></select></label>
      <label>Listing class<select aria-label="Listing class" value={assetClass} onChange={e=>setAssetClass(e.target.value)}><option value="">All classes</option><option value="ETF">Verified ETF directory</option></select></label>
    </div>
    <Coverage records={master.records}/><CatalogSourceInventoryPanel master={master}/>
    <div className="market-data-results" aria-label="Instrument search results">
      {rows.length===0?<p>No local matches. Load a permitted fund directory page or import an exchange catalogue below.</p>:rows.map(row=><div className="market-data-result" key={row.id}>
        <div><strong>{row.name}</strong><small>{row.id} · {row.isins.join(' / ')||'ISIN not supplied'} · {row.source}{row.assetClass?' · '+row.assetClass:''}{row.observedSession?' · observed '+row.observedSession:''}{row.ticker&&row.ticker!==row.code?' · '+row.ticker:''}</small>
          {conflictIds.has(row.id)&&<small role="status">Conflicting identifier — prior row retained</small>}</div>
        {row.venue==='BSE'||(byKey.get(row.key)>1)||conflictIds.has(row.id)?<span>Identity only</span>:<button type="button" onClick={()=>open(row)}>Open</button>}
      </div>)}
    </div>
    <details><summary>Manage local catalogue</summary>
      <p>MFapi directory metadata is fetched directly for personal use; no NAVs are downloaded by this action. Offset and page size are adjustable. Completed pages remain searchable offline. If the browser request fails, download a permitted JSON page directly and import it locally.</p>
      <div className="market-data-controls">
        <label>Offset<input type="number" min="0" value={offset} onChange={e=>setOffset(Number(e.target.value))}/></label>
        <label>Page size<input type="number" min="1" max="1000" value={limit} onChange={e=>setLimit(Number(e.target.value))}/></label>
        <label>Pages to load<input type="number" min="1" max="20" value={pages} onChange={e=>setPages(Number(e.target.value))}/></label>
        <label>Request timeout (ms)<input type="number" min="1000" max="60000" step="1000" value={timeout} onChange={e=>setTimeoutMs(Number(e.target.value))}/></label>
        <button type="button" disabled={busy} onClick={()=>acquire({kind:'page',offset,limit,timeoutMs:timeout})}>{busy?'Working…':'Load MFapi page'}</button>
      </div>
      <p><a href={`https://api.mfapi.in/mf?limit=${limit}&offset=${offset}`} target="_blank" rel="noreferrer">MFapi directory page</a> · <a href="https://archives.nseindia.com/content/equities/EQUITY_L.csv" target="_blank" rel="noreferrer">NSE equity CSV</a> · <a href="https://archives.nseindia.com/content/equities/eq_etfseclist.csv" target="_blank" rel="noreferrer">NSE ETF CSV</a> · <a href="https://archives.nseindia.com/content/equities/symbolchange.csv" target="_blank" rel="noreferrer">Symbol changes</a> · <a href="https://archives.nseindia.com/content/equities/namechange.csv" target="_blank" rel="noreferrer">Name changes</a> · <a href="https://www.nseindia.com/market-data/securities-available-for-trading" target="_blank" rel="noreferrer">NSE catalogue</a> · <a href="https://www.bseindia.com/corporates/List_Scrips.html" target="_blank" rel="noreferrer">BSE catalogue</a> · <a href="https://portal.amfiindia.com/spages/NAVAll.txt" target="_blank" rel="noreferrer">AMFI NAVAll report</a>. Download where authorized and import locally; no automatic exchange bulk scraping.</p>
      <div className="market-data-controls">
        <label>Catalogue source<select aria-label="Catalogue source" value={venue} onChange={e=>setVenue(e.target.value)}><option>NSE</option><option>NSE changes</option><option>BSE</option><option>AMFI</option><option>MFapi</option></select></label>
        <label>Import catalogue (CSV / TXT / JSON)<input aria-label="Import catalogue" type="file" accept=".csv,.txt,.json,text/csv,text/plain,application/json" disabled={busy} onChange={async e=>{
          const file=e.target.files?.[0];if(!file)return;
          try{await acquire({kind:'import',csv:await file.text(),venue,fileName:file.name,checkedAt:new Date().toISOString()});}
          catch(error){setMessage(error.message);}
          e.target.value='';
        }}/></label>
      </div>
      <p>{master.pages.length} completed pages · {master.imports.length} imports · {master.conflicts.length} conflicting identities · {(master.changes??[]).length} reported NSE name/symbol changes, {(master.changes??[]).filter(c=>c.linked).length} linked by exact symbol and name.</p>
      {master.changes?.length>0&&<details onToggle={e=>setChangesOpen(e.currentTarget.open)}><summary>Listing change history (not ticker redirects)</summary>{changesOpen&&master.changes.filter(c=>!query.trim()||[c.oldSymbol,c.newSymbol,c.oldName,c.newName].join(' ').toLowerCase().includes(query.toLowerCase())).slice(0,40).map(c=><p key={c.id}>{c.date} · {c.kind==='SYMBOL'?c.oldSymbol+' → '+c.newSymbol:c.oldName+' → '+c.newName} · {c.linked?'Corroborated catalogue alias':'Not linked; review identity'}</p>)}</details>}
      {master.pages.length>0&&<p>Last catalogue check: {master.pages.at(-1).checkedAt}. Total provider universe and active status unknown.</p>}
      {master.conflicts.length>0&&<details><summary>Identity conflict details</summary>{master.conflicts.slice(0,30).map(c=><section key={c.id}>
        <p>{c.id} · Prior record retained. The dates below are reported observations.</p>
        <ul>{(c.versions??[c.retained,c.incoming].map((identity,index)=>({identity,version:index}))).map(v=><li key={v.version}>
          {[v.identity.series,v.identity.securityId,v.identity.isins.join(' / '),v.identity.plan,v.identity.option].filter(Boolean).join(' · ')||'Unqualified identity'} · {v.identity.source}
          {' · '}{v.firstEvidence?.date??v.identity.observedSession??v.identity.reportedDate??'Report date unavailable'}
          {v.lastEvidence?.date&&v.lastEvidence.date!==v.firstEvidence?.date?' through '+v.lastEvidence.date:''}
        </li>)}</ul>
      </section>)}</details>}
      <label><input type="checkbox" checked={confirmClear} onChange={e=>setConfirmClear(e.target.checked)}/> Delete local catalogue</label>
      <button type="button" disabled={!confirmClear||busy} onClick={async()=>{await clearMaster();setConfirmClear(false);setOffset(0);setMessage('Local catalogue clear requested.');}}>Clear catalogue</button>
    </details>
    {warning&&<p role="alert">{warning}</p>}
    {message&&<p role="status">{message}</p>}
    <section aria-label="Reference refresh">
      <h3>Refresh permitted references</h3>
      <p>Refresh saved NAVs and ECB-derived currency references together. Network checks never make a delayed or retained observation live.</p>
      <div className="market-data-controls">
        <label><input type="checkbox" checked={funds} onChange={e=>setFunds(e.target.checked)}/> Saved fund NAVs</label>
        <label><input type="checkbox" checked={fx} onChange={e=>setFx(e.target.checked)}/> Currency references</label>
        <button type="button" disabled={checking||(!funds&&!fx)} onClick={refresh}>{checking?'Checking sources…':'Refresh references'}</button>
      </div>
      {result&&<div role="status"><p>{summarizeMarketReferenceRefresh(result)}</p>
        {result.rows.map(row=><div key={row.key} className="market-data-result"><div><strong>{row.key} · {row.state}</strong><small>Provider date: {row.date||'unavailable'} · {row.source||'No source'} · attempt: {row.checkedAt||'not attempted'} · observation checked: {row.observationCheckedAt?new Date(row.observationCheckedAt).toISOString():'unavailable'}</small>{row.reason&&<small>{row.reason}</small>}</div></div>)}
      </div>}
    </section>
    <ReferenceSchedule/>
    <Research/>
  </details>;
}
