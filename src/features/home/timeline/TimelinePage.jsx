import React,{useMemo,useState} from 'react';
import {useSettings} from '../../../context/SettingsContext.jsx';
import StoryPhoto from '../StoryPhoto.jsx';
import StoryFrame from '../StoryFrame.jsx';
import HomeHeaderActions,{HomeDataActions} from '../HomeHeaderActions.jsx';
import HomeUtilityJump from '../HomeUtilityJump.jsx';
import TimelineHeader from '../../../components/TimelineHeader.jsx';
import BreakingNews from '../../../components/BreakingNews.jsx';
import SectionsDataSourceToggle from '../../../components/SectionsDataSourceToggle.jsx';
import HomeNavigation from '../HomeNavigation.jsx';
import HomeUtilityRail from '../HomeUtilityRail.jsx';
import HomeReadingStatus from '../HomeReadingStatus.jsx';
import {useHomeWidgets} from '../useHomeWidgets.js';
import {useProductionReadiness} from '../../../hooks/useProductionReadiness.js';
import {usePullToRefresh} from '../../../hooks/usePullToRefresh.js';
import ArticleLink,{ArticleMeta} from '../ArticleLink.jsx';
import StoryIntelligence from '../StoryIntelligence.jsx';
import {presentArticle,sectionLabel} from '../articlePresentation.js';
import {eventCategories,timelineCategories,filterTimelineBuckets} from './timelinePresentation.js';
import {useTimelineViewModel} from './useTimelineViewModel.js';
import './timeline.css';
function EventReports({event,expansion,onExpand,showImages,showSummaries,eager}){
  const article=presentArticle(event.newest,showImages,360);
  const expanded=Boolean(expansion?.all);
  const reports=(expanded?event.allReports:event.reports).slice(1);
  const labels=eventCategories(event).map(sectionLabel);
  return <li className="home-timeline-event">
    <div className="home-event-clock">{event.latestPublishedAt?<time dateTime={new Date(event.latestPublishedAt).toISOString()}>{new Date(event.latestPublishedAt).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}</time>:<span>Time unknown</span>}</div>
    <article className="home-event-card">
      <StoryFrame className="home-event-card-body home-event-copy"
        photo={showImages ? <StoryPhoto article={article} relatedReports={event.allReports} variant="timeline" eager={eager}/> : null}
        meta={<div className="home-event-meta"><span className="home-event-category">{labels.join(' · ')||'News'}</span><span>{article.source||'Source unknown'}</span>{article.isBreaking===true&&<span className="home-event-breaking">Breaking</span>}{['positive','negative','neutral'].includes(article.sentiment?.label)&&<span>{article.sentiment.label}</span>}</div>}
        headline={<h3><ArticleLink article={article}/></h3>}
      >
        {showSummaries&&article.summary&&<p className="home-event-summary">{article.summary}</p>}
      </StoryFrame>
      {event.reportCount>1&&<details className="home-event-reports" open={Boolean(expansion?.open)} onToggle={e=>onExpand({open:e.currentTarget.open})}>
        <summary>{event.reportCount} related reports · {event.sources.length} listed sources</summary>
        {expansion?.open&&<>
          {event.firstPublishedAt&&<small>Coverage since {new Date(event.firstPublishedAt).toLocaleString()}</small>}
          <ol>{reports.map(row=>{
            const summary=showSummaries?presentArticle(row,false,240).summary:'';
            return <li key={row.key}><ArticleMeta article={row}/><ArticleLink article={row}/>{summary&&<p className="home-event-summary">{summary}</p>}</li>;
          })}</ol>
          {event.hiddenReports>0&&<button type="button" onClick={()=>onExpand({all:!expanded})}>{expanded?'Show fewer reports':'Show '+event.hiddenReports+' more reports'}</button>}
        </>}
      </details>}
      <StoryIntelligence article={article} coverage={event.allReports} showCritique={article.isBreaking === true || article.section === 'topStories' || eventCategories(event).includes('topStories')}/>
    </article>
  </li>;
}
import SectionsReadingFallback from '../SectionsReadingFallback.jsx';
export default function TimelinePage({active=true,executionPolicy='on-demand'}={}){
  const model=useTimelineViewModel({foreground:active,executionPolicy});
  return active?<TimelineReadingPage model={model}/>:null;
}
function TimelineReadingPage({model}){
  const {buckets,loading,warnings,refresh,at,rows,processing,processingWarning,delivery,showingPreview,olderSince,showImages:savedImages,showSummaries:savedSummaries}=model;
  useProductionReadiness('timeline-content',Boolean((loading||processing)&&!buckets.length));
  const {settings,updateSettings}=useSettings();
  const widgets=useHomeWidgets(rows,refresh);
  const [expandedEvents,setExpandedEvents]=useState({}),[category,setCategory]=useState('all'),[sessionDisplay,setSessionDisplay]=useState({});
  const showImages=sessionDisplay.showImages??savedImages,showSummaries=sessionDisplay.showSummaries??savedSummaries;
  const toggleDisplay=(key,value)=>{const next={...sessionDisplay,[key]:value};if(updateSettings({...settings,timeline:{...settings.timeline,...next}}))setSessionDisplay({});else setSessionDisplay(next);};
  const categories=useMemo(()=>timelineCategories(buckets),[buckets]);
  const visible=useMemo(()=>filterTimelineBuckets(buckets,category),[buckets,category]);
  const {themeToggleProps}=widgets;
  const marketTickerProps=null;
  const {pullDistance,refreshing}=usePullToRefresh(widgets.refresh);
  return <div className="page-container mode-timeline">
    <TimelineHeader title="Timeline" marketTickerProps={marketTickerProps} themeToggleProps={themeToggleProps} dataActions={<HomeDataActions refresh={widgets.refresh} label="Timeline"/>} actions={<HomeHeaderActions/>}/>
    <SectionsDataSourceToggle/>
    <main className="main-content home-timeline">
      <div role="status" style={{height:refreshing?36:pullDistance,overflow:'hidden'}}>{refreshing?'Refreshing…':'Pull to refresh'}</div>
      <BreakingNews items={widgets.breaking}/>
      <div className="home-reading-toolbar"><label className="home-category-control"><span className="home-category-label">Category</span> <select aria-label="Timeline category" value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All news</option>{categories.map(([key,count])=><option key={key} value={key}>{sectionLabel(key)} ({count})</option>)}{category!=='all'&&!categories.some(([key])=>key===category)&&<option value={category}>{sectionLabel(category)} (0)</option>}</select></label>
        <button type="button" aria-pressed={showImages} onClick={()=>toggleDisplay('showImages',!showImages)}>Images</button><button type="button" aria-pressed={showSummaries} onClick={()=>toggleDisplay('showSummaries',!showSummaries)}>Summaries</button><HomeUtilityJump/><span className="home-reading-order">Latest first</span>
      </div>
      <HomeReadingStatus loading={loading} processing={processing} at={at} warnings={warnings} processingWarning={processingWarning} delivery={delivery} showingPreview={showingPreview} olderSince={olderSince} visibleCount={visible.length} label="timeline"/>
      <div className="home-reading-grid">
        <div className="home-reading-primary">
          <HomeNavigation sections={visible.map(bucket=>({id:'timeline-bucket-'+bucket.key,label:bucket.label}))}/>
          <div data-home-event-stream>
            <SectionsReadingFallback layout="timeline" top={!buckets.length && category === 'all'} world={!buckets.length && (category === 'all' || category === 'world')} loading={loading || processing} retry={widgets.refresh}/>
            {visible.map((bucket,bucketIndex)=><section id={'timeline-bucket-'+bucket.key} key={bucket.key}><h2 className="home-timeline-day">{bucket.label}</h2><ol className="home-timeline-list">{bucket.events.map((event,eventIndex)=><EventReports eager={bucketIndex===0&&eventIndex<2} key={event.key} event={event} showImages={showImages} showSummaries={showSummaries} expansion={expandedEvents[event.key]} onExpand={patch=>setExpandedEvents(old=>({...old,[event.key]:{...old[event.key],...patch}}))}/>)}</ol></section>)}
            {!visible.length&&!loading&&!processing&&<div className="home-retry"><p role="status">{category==='all'?'No reports are available from the selected providers. Check the data notice or retry.':'No reports in this category. Select another category or refresh.'}</p><button type="button" onClick={()=>refresh(true)}>Retry Timeline</button></div>}
          </div>
        </div>
        <HomeUtilityRail widgets={widgets}/>
      </div>
    </main>
  </div>;
}
