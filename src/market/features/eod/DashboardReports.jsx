import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {FiFolder,FiRefreshCw} from 'react-icons/fi';
import {eodWorkerRequest,getSourceArchiveRevision,openExchangeReports,subscribeSourceArchive} from './eodWorkerClient.js';
import {dailyExchangeStatus,dailyNavStatus} from './dailyReportStatus.js';
import {calendarSource} from './eodCalendar.js';
import EodHistoryPanel from './EodHistoryPanel.jsx';
import LocalAmfiNavPanel from '../nav/LocalAmfiNavPanel.jsx';
import {AMFI_NAVALL_LOCAL,MFAPI_HISTORY_LOCAL} from '../nav/mfapiHistoryFile.js';
import {DashboardWorkspaceBackup} from '../portfolio/DashboardWorkspaceBackup.jsx';
import {usePortfolioMarketDay} from '../portfolio/usePortfolioMarketDay.js';
import {MarketFileButton} from '../../components/MarketFileButton.jsx';

const SOURCES=[
  {id:'NSE',name:'NSE',kind:'Cash report',accept:'.zip,.csv',exchange:true},
  {id:'BSE',name:'BSE',kind:'Cash report',accept:'.zip,.csv',exchange:true},
  {id:AMFI_NAVALL_LOCAL,name:'AMFI',kind:'NAVAll',accept:'.txt,.csv'},
  {id:MFAPI_HISTORY_LOCAL,name:'MFapi',kind:'NAV history',accept:'.json,application/json'},
];

function reportStatus(source,day,today,store){
  if(!store)return {status:'Checking…',last:null};
  return source.exchange?dailyExchangeStatus(source.id,day,today,store.eod):dailyNavStatus(source.id,day,store.nav);
}

export default function DashboardReports(){
  const today=usePortfolioMarketDay();
  const revision=useSyncExternalStore(subscribeSourceArchive,getSourceArchiveRevision,getSourceArchiveRevision);
  const [day,setDay]=useState(''),[status,setStatus]=useState(null),[retry,setRetry]=useState(0);
  const [detail,setDetail]=useState(null),[activity,setActivity]=useState(null),[busy,setBusy]=useState(false);
  const dialog=useRef(null),inFlight=useRef(false);
  const selected=day||today;
  useEffect(()=>{
    let current=true;
    eodWorkerRequest({kind:'archive-status'}).then(
      receipts=>{if(current)setStatus({revision,retry,receipts});},
      error=>{if(current)setStatus(before=>({revision,retry,error:error.message,receipts:before?.receipts}));}
    );
    return()=>{current=false;};
  },[revision,retry]);

  function openDetails(source){
    setDetail(source);
    dialog.current.showModal();
  }

  async function importReports(source,files){
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setActivity({text:source.name+' · Reading…'});
    try{
      if(source.exchange){
        const results=await openExchangeReports(files,source.id,(done,total)=>setActivity({text:`${source.name} · ${done}/${total}`}));
        const count=state=>results.filter(row=>row.state===state).length;
        const outcomes=[['SAVED','saved'],['REVERIFIED','verified'],['IDENTICAL','duplicates'],['REPACKAGED','alternate packages'],['CONFLICT','conflicts'],['RETAINED','rejected']];
        setActivity({text:`${source.name} · `+outcomes.filter(([state])=>count(state)).map(([state,label])=>`${count(state)} ${label}`).join(' · '),
          error:results.find(row=>row.state==='RETAINED')?.error});
      }else{
        const result=await eodWorkerRequest({kind:'amfi-ingest',file:files[0],today,source:source.id,retainOriginal:false});
        setActivity({text:`${source.name} · ${result.state.toLowerCase()} · ${result.receipt.accepted} NAVs · ${result.receipt.rejected} rejected`});
      }
    }catch(error){setActivity({text:source.name+' · Import failed',error:error.message});}
    finally{inFlight.current=false;setBusy(false);}
  }

  const receipts=status?.receipts;
  const selectedReceipts=detail?(detail.exchange?receipts?.eod.filter(item=>item.venue===detail.id):receipts?.nav.filter(item=>item.source===detail.id))??[]:[];
  return <section className="daily-update-centre market-board" aria-labelledby="daily-update-title">
    <header className="market-board-heading">
      <h2 id="daily-update-title">Daily reports</h2>
      <div className="market-board-actions">
        <label>Report date <input aria-label="Report date (India)" type="date" max={today} value={selected} onChange={event=>{
          const value=event.target.value;if(!value||value<=today)setDay(value);
        }}/></label>
        <button type="button" className="market-board-button" onClick={()=>setRetry(value=>value+1)}><FiRefreshCw aria-hidden="true"/> Refresh</button>
      </div>
    </header>
    <ul aria-label="Daily source status" className="daily-update-sources">{SOURCES.map(source=>{
      const {status:label,last}=reportStatus(source,selected,today,receipts);
      return <li key={source.id}>
        <header><strong>{source.name}</strong><small>{source.kind}</small></header>
        <span className="market-board-status">{label}</span>
        <small>Last saved <time dateTime={last??undefined}>{last??'—'}</time></small>
        <div className="market-board-actions">
          <MarketFileButton className="market-board-button" accept={source.accept} label={`Open ${source.name} report`} multiple={source.exchange} disabled={busy} onFiles={files=>importReports(source,files)}><FiFolder aria-hidden="true"/> Open…</MarketFileButton>
          <button type="button" className="market-board-button" aria-label={`${source.name} receipts`} onClick={()=>openDetails(source)}>Receipts</button>
        </div>
      </li>;
    })}</ul>
    {status?.error&&<div role="alert">Receipt check failed · {status.error}</div>}
    {activity&&<div role={activity.error?'alert':'status'} className="market-board-notice">{activity.text}{activity.error&&` · ${activity.error}`}</div>}
    <div className="market-board-footer">
      <DashboardWorkspaceBackup today={today}/>
      <details><summary>Source links</summary><ul>
        <li><a href={calendarSource} target="_blank" rel="noreferrer">NSE cash calendar</a></li>
        <li><a href="https://archives.nseindia.com/content/circulars/CMTR76941.pdf" target="_blank" rel="noreferrer">NSE special session</a></li>
        <li><a href="https://www.nseindia.in/static/nse-terms-of-use" target="_blank" rel="noreferrer">NSE terms</a></li>
        <li><a href="https://marketdata.bseindia.com/" target="_blank" rel="noreferrer">BSE data access</a></li>
        <li><a href="https://www.amfiindia.com/terms-of-use" target="_blank" rel="noreferrer">AMFI terms</a></li>
      </ul></details>
    </div>
    <dialog ref={dialog} className="market-board-dialog" aria-labelledby="daily-receipts-title" onClose={()=>setDetail(null)}>
      <header className="market-board-heading"><h2 id="daily-receipts-title">{detail?.name} receipts</h2><button type="button" className="market-board-button" onClick={()=>dialog.current.close()}>Close</button></header>
      {detail&&<>
        {selectedReceipts.length>0?<div className="market-board-table"><table><thead><tr><th>Report</th><th>Date</th><th>Rows</th><th>Status</th></tr></thead><tbody>
          {selectedReceipts.map(item=><tr key={item.id??item.digest}><td>{item.fileName}</td><td>{item.date??`${item.dates[0]} – ${item.dates.at(-1)}`}</td><td>{item.accepted}</td><td>{item.revisionPending?'Conflict':item.backupOnly?'Original needed':'Retained'}</td></tr>)}
        </tbody></table></div>:<div role="status">No local receipts</div>}
        {detail.exchange?<EodHistoryPanel key={detail.id} selection={{venue:detail.id,date:selected}}/>:<LocalAmfiNavPanel key={detail.id} selection={{source:detail.id,date:selected}}/>}
      </>}
    </dialog>
  </section>;
}
