import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import TimelineHeader from '../../../components/TimelineHeader.jsx';
import BreakingNews from '../../../components/BreakingNews.jsx';
import DailyDigestSection from '../../../components/DailyDigestSection.jsx';
import SectionsDataSourceToggle from '../../../components/SectionsDataSourceToggle.jsx';
import HomeCityNews from '../HomeCityNews.jsx';
import TravelLocationBanner from '../../../components/travel/TravelLocationBanner.jsx';
import HomeNavigation from '../HomeNavigation.jsx';
import { useHomeWidgets } from '../useHomeWidgets.js';
import { usePullToRefresh } from '../../../hooks/usePullToRefresh.js';
import QuickWeather from '../../../components/QuickWeather.jsx';
import ArticleLink, { ArticleMeta } from '../ArticleLink.jsx';
import { useTimelineViewModel } from './useTimelineViewModel.js';
import './timeline.css';
function EventReports({ event, expansion, onExpand }) {
  const expanded=Boolean(expansion?.all);
  const reports=(expanded?event.allReports:event.reports).slice(1);
  return <li><ArticleMeta article={event.newest}/><h3><ArticleLink article={event.newest}/></h3>
    {event.reportCount>1 && <details className="home-event-reports" open={Boolean(expansion?.open)} onToggle={e=>onExpand({open:e.currentTarget.open})}><summary>{event.reportCount} related reports · {event.sources.length} listed sources</summary>
      <ol>{reports.map(row=><li key={row.key}><ArticleMeta article={row}/><ArticleLink article={row}/></li>)}</ol>
      {event.hiddenReports>0 && <button type="button" onClick={()=>onExpand({all:!expanded})}>{expanded?'Show fewer reports':'Show '+event.hiddenReports+' more reports'}</button>}
    </details>}
  </li>;
}
export default function TimelinePage() {
  const { buckets, loading, warnings, refresh, at, rows, processing, processingWarning } = useTimelineViewModel();
  const widgets=useHomeWidgets(rows,refresh);
  const [expandedEvents,setExpandedEvents]=useState({});
  const {themeToggleProps}=widgets;
  const marketTickerProps=null; // Existing widget owns its MarketContext lifecycle.
  const {pullDistance,refreshing}=usePullToRefresh(widgets.refresh);
  return <div className="page-container mode-timeline">
    <TimelineHeader title="Timeline" marketTickerProps={marketTickerProps} themeToggleProps={themeToggleProps} actions={<div className="header__actions"><button type="button" onClick={widgets.refresh}>Refresh</button><Link to="/refresh" aria-label="Refresh options">↻</Link><Link to="/settings" aria-label="Settings">⚙</Link></div>} />
    <SectionsDataSourceToggle />
    <main className="main-content home-timeline">
      <div role="status" style={{height:refreshing?36:pullDistance,overflow:'hidden'}}>{refreshing?'Refreshing…':'Pull to refresh'}</div>
      <BreakingNews items={widgets.breaking}/>
      <QuickWeather />
      <TravelLocationBanner profile={widgets.travel.profile}/>
      <HomeCityNews rows={widgets.travel.localRows} city={widgets.activeCity}/>
      {widgets.travel.profile?.prioritizeStories&&widgets.travel.profile.key!==String(widgets.activeCity||'').toLowerCase()&&<HomeCityNews rows={widgets.travel.localRows} city={widgets.travel.profile.key}/>}
      <DailyDigestSection {...widgets.digest} onRefresh={widgets.digest.refresh}/>
      <div role="status">{loading ? 'Updating timeline…' : at ? 'Last received ' + new Date(at).toLocaleTimeString() : 'No articles received yet.'}</div>
      {processing && <p role="status">Organizing reports…</p>}
      {processingWarning && <p role="status">{processingWarning}</p>}
      {warnings.map(message => <p key={message} role="status">{message}</p>)}
      <HomeNavigation sections={buckets.map((bucket,index)=>({id:'timeline-bucket-'+index,label:bucket.label}))}/>
      {buckets.map((bucket,index)=><section id={'timeline-bucket-'+index} key={bucket.key}><h2 className="home-timeline-day">{bucket.label}</h2><ol className="home-timeline-list">{bucket.events.map(event=><EventReports key={event.key} event={event} expansion={expandedEvents[event.key]} onExpand={patch=>setExpandedEvents(old=>({...old,[event.key]:{...old[event.key],...patch}}))}/>)}</ol></section>)}
      {!buckets.length && !loading && !processing && <p>No articles in this time window. Adjust Timeline hours in Settings or refresh.</p>}
    </main>
  </div>;
}
