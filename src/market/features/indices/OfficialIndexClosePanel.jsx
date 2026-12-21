import React,{useId,useRef,useState} from 'react';
import {FiDownload,FiFolder} from 'react-icons/fi';
import {MarketFileButton} from '../../components/MarketFileButton.jsx';
import {saveMarketFile} from '../../components/marketFileSave.js';
import {validDay} from '../history/historyQuality.js';
import {sessionSchedule} from '../eod/eodCalendar.js';
import {MAX_OFFICIAL_INDEX_CLOSE_BYTES,parseLocalOfficialCloseFile} from './officialIndexClose.js';

export const NSE_INDICES_DAILY_REPORTS='https://www.niftyindices.com/reports/daily-reports';

function dateInIndia(now){
  return new Date(now+330*60_000);
}

function suggestedReportDay(now,sourceDay){
  const india=dateInIndia(now);
  const today=india.toISOString().slice(0,10);
  if(validDay(sourceDay)&&sourceDay<=today)return sourceDay;
  for(let offset=1;offset<=7;offset++){
    const candidate=new Date(india.getTime()-offset*86400_000).toISOString().slice(0,10);
    const schedule=sessionSchedule('NSE',candidate);
    if(schedule==='SCHEDULED'||schedule==='SPECIAL')return candidate;
  }
  return '';
}

export function useOfficialIndexClose(now,sourceDay){
  const [selectedDay,setSelectedDay]=useState('');
  const [report,setReport]=useState(null);
  const [activity,setActivity]=useState(null);
  const busy=useRef(false);
  const today=dateInIndia(now).toISOString().slice(0,10);
  const day=selectedDay||report?.day||suggestedReportDay(now,sourceDay);
  const filename=validDay(day)?`ind_close_all_${day.slice(8)}${day.slice(5,7)}${day.slice(0,4)}.csv`:null;
  const sourceUrl=filename&&day<=today?`https://www.niftyindices.com/Daily_Snapshot/${filename}`:null;

  async function open([file]){
    if(!file||busy.current)return;
    busy.current=true;
    setActivity({pending:'Opening CSV…'});
    try{
      if(file.size>MAX_OFFICIAL_INDEX_CLOSE_BYTES)throw new Error('The closing CSV exceeds 512 KiB.');
      const opened=parseLocalOfficialCloseFile(await file.arrayBuffer(),{fileName:file.name});
      if(opened.day>today)throw new Error('The trading date is in the future.');
      setReport(opened);
      setSelectedDay(opened.day);
      setActivity(null);
    }catch(error){setActivity({error:error.message});}
    finally{busy.current=false;}
  }

  async function save(){
    if(!report||busy.current)return;
    busy.current=true;
    setActivity({pending:'Saving CSV…'});
    try{
      await saveMarketFile(report.fileName,'text/csv',report.blob);
      setActivity(null);
    }catch(error){setActivity({error:error.message});}
    finally{busy.current=false;}
  }

  return {day,today,sourceUrl,filename,setSelectedDay,report,activity,open,save};
}

export function OfficialIndexClosePanel({state,showRows=false}){
  const headingId=useId();
  const {day,today,sourceUrl,filename,setSelectedDay,report,activity,open,save}=state;
  return <section className="market-board" aria-labelledby={headingId}>
    <header className="market-board-heading">
      <h2 id={headingId}>Official NSE closing CSV</h2>
      {report&&<span className="market-board-status">Open snapshot <time dateTime={report.day}>{report.day}</time></span>}
    </header>
    <div className="market-board-actions">
      <label>Trading date <input type="date" max={today} value={day} onChange={event=>setSelectedDay(event.target.value)}/></label>
      {sourceUrl&&<a className="market-board-button" href={sourceUrl} download={filename} target="_blank" rel="noreferrer">
        <FiDownload aria-hidden="true"/> Download official CSV
      </a>}
      <MarketFileButton label="Open downloaded closing CSV" accept=".csv,text/csv" className="market-board-button" disabled={Boolean(activity?.pending)} onFiles={open}>
        <FiFolder aria-hidden="true"/> Open downloaded CSV…
      </MarketFileButton>
      {report&&<button className="market-board-button" type="button" onClick={save} disabled={Boolean(activity?.pending)}>
        <FiDownload aria-hidden="true"/> Save displayed CSV…
      </button>}
    </div>
    <div className="market-board-actions">
      <small>NSE Indices · {report?'Trading date in IST':'End-of-day index report'}</small>
      <a href={NSE_INDICES_DAILY_REPORTS} target="_blank" rel="noreferrer">Publication calendar ↗</a>
    </div>
    {activity?.pending&&<small role="status">{activity.pending}</small>}
    {activity?.error&&<div role="alert" className="market-board-notice">{activity.error}</div>}
    {showRows&&report&&<div className="market-board-table">
      <table aria-label="Closing values from the open CSV"><thead><tr><th>Index</th><th>Official close</th></tr></thead>
        <tbody>{report.rows.map(row=><tr key={row.id}><th scope="row">{row.name}</th><td>{row.publishedClose}</td></tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
