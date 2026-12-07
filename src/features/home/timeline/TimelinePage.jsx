import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import TimelineHeader from '../../../components/TimelineHeader.jsx';
import BreakingNews from '../../../components/BreakingNews.jsx';
import DailyDigestSection from '../../../components/DailyDigestSection.jsx';
import SectionsDataSourceToggle from '../../../components/SectionsDataSourceToggle.jsx';
import HomeCityNews from '../HomeCityNews.jsx';
import { useHomeWidgets } from '../useHomeWidgets.js';
import { usePullToRefresh } from '../../../hooks/usePullToRefresh.js';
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
  const { buckets, loading, warnings, refresh, at, rows } = useTimelineViewModel();
  const widgets=useHomeWidgets(rows,refresh);
  const {themeToggleProps}=widgets;
  const marketTickerProps=null; // Existing widget owns its MarketContext lifecycle.
  const {pullDistance,refreshing}=usePullToRefresh(widgets.refresh);
  return <div className="page-container mode-timeline">
    <TimelineHeader title="Timeline" marketTickerProps={marketTickerProps} themeToggleProps={themeToggleProps} actions={<div className="header__actions"><button type="button" onClick={widgets.refresh}>Refresh</button><Link to="/settings" aria-label="Settings">⚙</Link></div>} />
    <SectionsDataSourceToggle />
    <main className="main-content home-timeline">
      <div role="status" style={{height:refreshing?36:pullDistance,overflow:'hidden'}}>{refreshing?'Refreshing…':'Pull to refresh'}</div>
      <BreakingNews items={widgets.breaking}/>
      <QuickWeather />
      <HomeCityNews rows={rows} city={widgets.activeCity}/>
      <DailyDigestSection {...widgets.digest} onRefresh={widgets.digest.refresh}/>
      <div role="status">{loading ? 'Updating timeline…' : at ? 'Last received ' + new Date(at).toLocaleTimeString() : 'No articles received yet.'}</div>
      {warnings.map(message => <p key={message} role="status">{message}</p>)}
      {buckets.map(bucket=><section key={bucket.key}><h2 className="home-timeline-day">{bucket.label}</h2><ol className="home-timeline-list">{bucket.events.map(event=><EventReports key={event.key} event={event}/>)}</ol></section>)}
      {!buckets.length && !loading && <p>No articles in this time window. Adjust Timeline hours in Settings or refresh.</p>}
    </main>
  </div>;
}
