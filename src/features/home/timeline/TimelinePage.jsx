import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import TimelineHeader from '../../../components/TimelineHeader.jsx';
import QuickWeather from '../../../components/QuickWeather.jsx';
import ArticleLink, { ArticleMeta } from '../ArticleLink.jsx';
import { useTimelineViewModel } from './useTimelineViewModel.js';
import './timeline.css';
function EventReports({ event }) {
  const [expanded,setExpanded]=useState(false);
  const reports=(expanded?event.allReports:event.reports).slice(1);
  return <li><ArticleMeta article={event.newest}/><h3><ArticleLink article={event.newest}/></h3>
    {event.reportCount>1 && <details className="home-event-reports"><summary>{event.reportCount} related reports · {event.sources.length} listed sources</summary>
      <ol>{reports.map(row=><li key={row.key}><ArticleMeta article={row}/><ArticleLink article={row}/></li>)}</ol>
      {event.hiddenReports>0 && <button type="button" onClick={()=>setExpanded(v=>!v)}>{expanded?'Show fewer reports':'Show '+event.hiddenReports+' more reports'}</button>}
    </details>}
  </li>;
}
export default function TimelinePage() {
  const { buckets, loading, warnings, refresh, at } = useTimelineViewModel();
  return <div className="page-container mode-timeline">
    <TimelineHeader title="Timeline" actions={<div className="header__actions"><button type="button" onClick={() => refresh()}>Refresh</button><Link to="/settings" aria-label="Settings">⚙</Link></div>} />
    <main className="main-content home-timeline">
      <QuickWeather />
      <div role="status">{loading ? 'Updating timeline…' : at ? 'Last received ' + new Date(at).toLocaleTimeString() : 'No articles received yet.'}</div>
      {warnings.map(message => <p key={message} role="status">{message}</p>)}
      {buckets.map(bucket=><section key={bucket.key}><h2 className="home-timeline-day">{bucket.label}</h2><ol className="home-timeline-list">{bucket.events.map(event=><EventReports key={event.key} event={event}/>)}</ol></section>)}
      {!buckets.length && !loading && <p>No articles in this time window. Adjust Timeline hours in Settings or refresh.</p>}
    </main>
  </div>;
}
