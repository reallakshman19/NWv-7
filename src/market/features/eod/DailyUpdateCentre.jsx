import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {eodWorkerRequest,getSourceArchiveRevision,subscribeSourceArchive} from './eodWorkerClient.js';
import {dailyExchangeStatus,dailyNavStatus} from './dailyReportStatus.js';
import {calendarSource} from './eodCalendar.js';
import EodHistoryPanel from './EodHistoryPanel.jsx';
import LocalAmfiNavPanel from '../nav/LocalAmfiNavPanel.jsx';
import {AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL} from '../nav/mfapiHistoryFile.js';
import {WorkspaceBackup} from '../portfolio/WorkspaceBackup.jsx';
import {usePortfolioMarketDay} from '../portfolio/usePortfolioMarketDay.js';
import './dailyUpdateCentre.css';

export default function DailyUpdateCentre(){
  const today=usePortfolioMarketDay();
  const revision=useSyncExternalStore(subscribeSourceArchive,getSourceArchiveRevision,getSourceArchiveRevision);
  const [opened,setOpened]=useState(false),[day,setDay]=useState(''),[status,setStatus]=useState(null),[retry,setRetry]=useState(0);
  const [exchangeTarget,setExchangeTarget]=useState(null),[navTarget,setNavTarget]=useState(null);
  const exchange=useRef(null),nav=useRef(null);
  const selected=day||today;
  useEffect(()=>{
    if(!opened)return;
    let current=true;
    eodWorkerRequest({kind:'archive-status'}).then(
      receipts=>{if(current)setStatus({revision,retry,receipts});},
      error=>{if(current)setStatus(before=>({revision,retry,error:error.message,receipts:before?.receipts}));}
    );
    return()=>{current=false;};
  },[opened,revision,retry]);

  const ready=status?.revision===revision&&status?.retry===retry;
  const receipts=status?.receipts;
  const rows=receipts?[
    ...['NSE','BSE'].map(venue=>({id:venue,name:venue+' final cash report',...dailyExchangeStatus(venue,selected,today,receipts.eod)})),
    {id:AMFI_NAVALL_LOCAL,name:'AMFI NAVAll',...dailyNavStatus(AMFI_NAVALL_LOCAL,selected,receipts.nav)},
    {id:MFAPI_HISTORY_LOCAL,name:'MFapi local history',...dailyNavStatus(MFAPI_HISTORY_LOCAL,selected,receipts.nav)},
  ]:[];

  function openSource(id){
    const isExchange=id==='NSE'||id==='BSE',target=isExchange?exchange.current:nav.current;
    if(isExchange)setExchangeTarget({venue:id,date:selected});
    else setNavTarget({source:id,date:selected});
    if(target){target.open=true;target.querySelector('summary')?.focus();}
  }

  return <details className="market-workspace__panel daily-update-centre" onToggle={event=>setOpened(event.currentTarget.open)}>
    <summary>Daily Update Centre</summary>
    <p>Check the selected date against local source receipts. Import files you are authorized to retain. Publication status depends on source evidence.</p>
    <div className="market-data-controls">
      <label>Report date (India)<input type="date" max={today} value={selected} onChange={event=>{
        const value=event.target.value;if(!value||value<=today)setDay(value);
      }}/></label>
      <button type="button" onClick={()=>setRetry(value=>value+1)}>Refresh receipt status</button>
    </div>
    {!ready&&<p role="status">Checking local receipts…</p>}
    {ready&&status.error&&<p role="alert">Receipt check failed. {status.error} {receipts?'Showing the last loaded receipt status.':''}</p>}
    {rows.length>0&&<ul aria-label="Daily source status" className="daily-update-sources">{rows.map(r=><li key={r.id}>
      <strong>{r.name}</strong><span>{r.status}</span>
      <small>Last eligible local date {r.last??'unavailable'}</small>
      <button type="button" onClick={()=>openSource(r.id)}>Open {r.name} imports and receipts</button>
    </li>)}</ul>}
    <p>
      <a href={calendarSource} target="_blank" rel="noreferrer">NSE cash calendar</a>{' · '}
      <a href="https://archives.nseindia.com/content/circulars/CMTR76941.pdf" target="_blank" rel="noreferrer">NSE special-session notice</a>{' · '}
      <a href="https://www.nseindia.in/static/nse-terms-of-use" target="_blank" rel="noreferrer">NSE terms</a>{' · '}
      <a href="https://marketdata.bseindia.com/" target="_blank" rel="noreferrer">BSE data access</a>{' · '}
      <a href="https://www.amfiindia.com/terms-of-use" target="_blank" rel="noreferrer">AMFI terms</a>
    </p>
    <EodHistoryPanel panelRef={exchange} selection={exchangeTarget}/>
    <LocalAmfiNavPanel panelRef={nav} selection={navTarget}/>
    <WorkspaceBackup today={today}/>
  </details>;
}
