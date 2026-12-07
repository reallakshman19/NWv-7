import React,{useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import TimelineHeader from '../../../components/TimelineHeader.jsx';
import BreakingNews from '../../../components/BreakingNews.jsx';
import SectionsDataSourceToggle from '../../../components/SectionsDataSourceToggle.jsx';
import HomeNavigation from '../HomeNavigation.jsx';
import HomeUtilityRail from '../HomeUtilityRail.jsx';
import HomeReadingStatus from '../HomeReadingStatus.jsx';
import {useHomeWidgets} from '../useHomeWidgets.js';
import {usePullToRefresh} from '../../../hooks/usePullToRefresh.js';
import ArticleLink,{ArticleMeta} from '../ArticleLink.jsx';
import StoryIntelligence from '../StoryIntelligence.jsx';
import {presentArticle,sectionLabel} from '../articlePresentation.js';
import {eventCategories,timelineCategories,filterTimelineBuckets} from './timelinePresentation.js';
import {useTimelineViewModel} from './useTimelineViewModel.js';
import './timeline.css';
function Thumbnail({src}){
  const [failed,setFailed]=useState(false);
  return !failed&&src?<img className="home-event-image" src={src} alt="" loading="lazy" decoding="async" onError={()=>setFailed(true)}/>:null;
}
function EventReports({event,expansion,onExpand,showImages,showSummaries}){
  const article=presentArticle(event.newest,showImages);
  const expanded=Boolean(expansion?.all);
  const reports=(expanded?event.allReports:event.reports).slice(1);
  const labels=eventCategories(event).map(sectionLabel);
  return <li className="home-timeline-event">
    <div className="home-event-clock">{event.latestPublishedAt?<time dateTime={new Date(event.latestPublishedAt).toISOString()}>{new Date(event.latestPublishedAt).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}</time>:<span>Time unknown</span>}</div>
    <article className="home-event-card">
      <div className="home-event-card-body">
        <div className="home-event-copy">
          <div className="home-event-meta"><span className="home-event-category">{labels.join(' · ')||'News'}</span><span>{article.source||'Source unknown'}</span>{article.isBreaking===true&&<span className="home-event-breaking">Breaking</span>}{['positive','negative','neutral'].includes(article.sentiment?.label)&&<span>{article.sentiment.label}</span>}</div>
          <h3><ArticleLink article={article}/></h3>
          {showSummaries&&article.summary&&<p className="home-event-summary">{article.summary}</p>}
        </div>
        {article.imageUrl&&<Thumbnail key={article.imageUrl} src={article.imageUrl}/>}
      </div>
      {event.reportCount>1&&<details className="home-event-reports" open={Boolean(expansion?.open)} onToggle={e=>onExpand({open:e.currentTarget.open})}>
        <summary>{event.reportCount} related reports · {event.sources.length} listed sources</summary>
        {event.firstPublishedAt&&<small>Coverage since {new Date(event.firstPublishedAt).toLocaleString()}</small>}
        <ol>{reports.map(row=><li key={row.key}><ArticleMeta article={row}/><ArticleLink article={row}/></li>)}</ol>
        {event.hiddenReports>0&&<button type="button" onClick={()=>onExpand({all:!expanded})}>{expanded?'Show fewer reports':'Show '+event.hiddenReports+' more reports'}</button>}
      </details>}
      <StoryIntelligence article={article}/>
    </article>
  </li>;
}
export default function TimelinePage(){
  const {buckets,loading,warnings,refresh,at,rows,processing,processingWarning}=useTimelineViewModel();
  const widgets=useHomeWidgets(rows,refresh);
  const [expandedEvents,setExpandedEvents]=useState({}),[category,setCategory]=useState('all'),[showImages,setShowImages]=useState(true),[showSummaries,setShowSummaries]=useState(true);
  const categories=useMemo(()=>timelineCategories(buckets),[buckets]);
  const visible=useMemo(()=>filterTimelineBuckets(buckets,category),[buckets,category]);
  const {themeToggleProps}=widgets;
  const marketTickerProps=null;
  const {pullDistance,refreshing}=usePullToRefresh(widgets.refresh);
  return <div className="page-container mode-timeline">
    <TimelineHeader title="Timeline" marketTickerProps={marketTickerProps} themeToggleProps={themeToggleProps} actions={<div className="header__actions"><button type="button" className="header__action-btn" aria-label="Refresh Timeline" onClick={widgets.refresh}>↻</button><Link to="/refresh" className="header__action-btn" aria-label="Refresh options">⏱</Link><Link to="/settings" className="header__action-btn" aria-label="Settings">⚙</Link></div>}/>
    <SectionsDataSourceToggle/>
    <main className="main-content home-timeline">
      <div role="status" style={{height:refreshing?36:pullDistance,overflow:'hidden'}}>{refreshing?'Refreshing…':'Pull to refresh'}</div>
      <BreakingNews items={widgets.breaking}/>
      <div className="home-reading-toolbar"><label>Category <select aria-label="Timeline category" value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All news</option>{categories.map(([key,count])=><option key={key} value={key}>{sectionLabel(key)} ({count})</option>)}{category!=='all'&&!categories.some(([key])=>key===category)&&<option value={category}>{sectionLabel(category)} (0)</option>}</select></label>
        <button type="button" aria-pressed={showImages} onClick={()=>setShowImages(v=>!v)}>Images</button><button type="button" aria-pressed={showSummaries} onClick={()=>setShowSummaries(v=>!v)}>Summaries</button><span>Latest first</span>
      </div>
      <HomeReadingStatus loading={loading} processing={processing} at={at} warnings={warnings} processingWarning={processingWarning} label="timeline"/>
      <div className="home-reading-grid">
        <div className="home-reading-primary">
          <HomeNavigation sections={visible.map(bucket=>({id:'timeline-bucket-'+bucket.key,label:bucket.label}))}/>
          <div data-home-event-stream>
            {visible.map(bucket=><section id={'timeline-bucket-'+bucket.key} key={bucket.key}><h2 className="home-timeline-day">{bucket.label}</h2><ol className="home-timeline-list">{bucket.events.map(event=><EventReports key={event.key} event={event} showImages={showImages} showSummaries={showSummaries} expansion={expandedEvents[event.key]} onExpand={patch=>setExpandedEvents(old=>({...old,[event.key]:{...old[event.key],...patch}}))}/>)}</ol></section>)}
            {!visible.length&&!loading&&!processing&&<p role="status">{category==='all'?'No articles in this time window. Adjust Timeline hours in Settings or refresh.':'No reports in this category. Select another category or refresh.'}</p>}
          </div>
        </div>
        <HomeUtilityRail widgets={widgets}/>
      </div>
    </main>
  </div>;
}
