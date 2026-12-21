import React,{useId} from 'react';
import {FiDownload,FiFolder} from 'react-icons/fi';
import {MarketFileButton} from '../../components/MarketFileButton.jsx';

const NSE_INDICES_DAILY_REPORTS='https://www.niftyindices.com/reports/daily-reports';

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
