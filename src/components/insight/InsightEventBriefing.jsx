import {useNews} from '../../context/NewsContext.jsx';
import {getSettings} from '../../utils/storage.js';
import {fingerprintPreference} from '../../services/sectionRefreshState.js';
import {chooseInsightRankAuthority} from '../../services/insightRankAuthority.js';
import {sectionPreferenceKey} from '../../data/orchestrator/appSectionsRequest.js';
import {selectRankedInsightStories} from '../../services/insightRankedSelection.js';
import {INSIGHT_RANK_POLICY} from '../../services/insightRankAuthority.js';
import InsightQualification from './InsightQualification.jsx';
import InsightAngleLabel from './InsightAngleLabel.jsx';
import {useSettings} from '../../context/SettingsContext.jsx';
import {insightReaderSettings} from '../../services/insightHistoryPolicy.js';
import InsightRankPresence from './InsightRankPresence.jsx';
import React, {useMemo, useRef, useState, useEffect} from 'react';
import {buildEventBriefings, resolveBriefingSelection} from '../../services/insightEventBriefing.js';
import InsightBriefingDetail from './InsightBriefingDetail.jsx';
import InsightReaderMedia from './InsightReaderMedia.jsx';
import {useInsightPublishedMedia} from '../../hooks/useInsightPublishedMedia.js';
import {assignInsightMedia} from '../../services/insightReaderPresentation.js';
import '../../styles/InsightBriefing.css';
import '../../styles/InsightReaderTypography.css';

export default function InsightEventBriefing({result}) {
  const [initialObservedAt] = useState(()=>Date.now());
  const news=useNews();
  const {settings}=useSettings();
  const {historyHours,showImages,readingSize,summaryLimit,timelineLimit}=insightReaderSettings(settings.insight);
  const preferenceFingerprint=fingerprintPreference(sectionPreferenceKey(getSettings()));
  const liveAuthority=news?.envelope?.data?.insightRankAuthority;
  const cachedAuthority=result?.topStoriesAuthority;
  const frontPage=news?.newsData?.frontPage;
  const authority=useMemo(()=>{const current=chooseInsightRankAuthority(liveAuthority,cachedAuthority,frontPage,preferenceFingerprint);return current?{...current,publishedRankHistory:cachedAuthority?.publishedRankHistory||[]}:null;},[liveAuthority,cachedAuthority,frontPage,preferenceFingerprint]);
  const allEvents = useMemo(()=>buildEventBriefings(result),[result]);
  const rankClock=result?.retentionReferenceMs??initialObservedAt;
  const events=useMemo(()=>selectRankedInsightStories(allEvents,authority,Math.max(rankClock,authority?.rankedAt||0),{historyHours,registry:result?.storyRegistry}),[allEvents,authority,rankClock,historyHours,result?.storyRegistry]);
  const eventsById=useMemo(()=>new Map(allEvents.map(event=>[event.id,event])),[allEvents]);
  const anchorFor = event => event ? {id:event.id,rankedAnchorUrl:event.rankedAnchorUrl,storyId:event.continuity?.id,threadId:event.continuity?.thread?.id,memberIds:event.memberIds,memberUrls:event.memberUrls} : null;
  const [selectionState,setSelectionState] = useState(()=>({events,anchor:anchorFor(events[0]),contextRoot:null}));
  const selection = selectionState.anchor;
  const [view,setView] = useState('Overview');
  const publishedMedia=useInsightPublishedMedia(showImages,result);
  const mediaClock=result?.retentionReferenceMs??initialObservedAt;
  const [detailOpen,setDetailOpen] = useState(false);
  const [threadNotice,setThreadNotice]=useState(false);
  const listRef = useRef(null);
  const selectedButton = useRef(null);
  const scrollRef = useRef(0);
  const focusBack = useRef(false);
  const headingRef=useRef(null);
  const displayed=events;
  const listMedia=useMemo(()=>showImages?assignInsightMedia(displayed.filter(event=>event.leadMatchesHeadline).map(event=>event.lead),mediaClock,publishedMedia):new Map(),[displayed,showImages,publishedMedia,mediaClock]);
  const featuredImageId=useMemo(()=>displayed.find(event=>event.featured&&listMedia.has(event.lead?.id))?.id,[displayed,listMedia]);
  const contextRoot=selectionState.contextRoot&&events.some(event=>event.rankedAnchorUrl===selectionState.contextRoot)?selectionState.contextRoot:null;
  const resolved = useMemo(()=>{
    const pool=contextRoot?allEvents:events;
    if(!selection)return {event:events[0]||null,state:'initial'};
    const exact=pool.find(event=>event.id===selection.id&&(!selection.rankedAnchorUrl||event.rankedAnchorUrl===selection.rankedAnchorUrl));
    if(exact)return {event:exact,state:'retained'};
    const matched=resolveBriefingSelection(pool,selection);
    return matched.event||contextRoot?matched:{event:events[0]||null,state:'initial'};
  },[allEvents,events,selection,contextRoot]);
  const current = events.find(event=>event.id===resolved.event?.id)||resolved.event;
  // Adjust selection only when a new edition arrives, not from an effect.
  // Retain the previous anchor if no unique successor exists.
  if(selectionState.events !== events) {
    setSelectionState({events,anchor:current ? anchorFor(current) : null,contextRoot});
    setThreadNotice(resolved.state==='thread-retained');
  }
  useEffect(()=>{
    if(!detailOpen && focusBack.current) {
      focusBack.current=false;
      if(listRef.current) listRef.current.scrollTop=scrollRef.current;
      selectedButton.current?.focus({preventScroll:true});
    }else if(detailOpen&&window.matchMedia('(max-width:720px)').matches){
      headingRef.current?.focus({preventScroll:true});
      headingRef.current?.scrollIntoView({block:'start'});
    }
  },[detailOpen]);
  const choose = (event,related=false) => {
    scrollRef.current=listRef.current?.scrollTop || 0;
    setSelectionState({events,anchor:anchorFor(event),contextRoot:related?(contextRoot||current?.rankedAnchorUrl||null):null});
    setView('Overview'); setDetailOpen(true);setThreadNotice(false);
  };
  const back = () => {focusBack.current=true;setDetailOpen(false);};
  return <div className={'ib-root'+(detailOpen?' ib-detail-open':'')} data-reading-size={readingSize} data-insight-briefing>
    <div className="ib-layout">
      <section className="ib-list" aria-label="Ranked events" ref={listRef}>
        <h2>Top {INSIGHT_RANK_POLICY.storyLimit} Insight <span className="ib-meta">{events.length} selected</span></h2>
        <p className="ib-meta">From the Top {INSIGHT_RANK_POLICY.candidateLimit} ranked news stories · {authority?.rows?.length??0} ranked candidates</p>
        {!authority&&<InsightQualification kind="warning">Top Stories ranking is not yet available. Source reports are retained for the next shared edition.</InsightQualification>}
        {!Array.isArray(result?.rankedParents) && <InsightQualification>Only featured stories are available in this edition.</InsightQualification>}
        {!events.length && authority&&<p>No multi-angle stories identified in this edition.</p>}
        {displayed.map(event=><div key={event.id} className={'ib-story-card'+(event.id===featuredImageId?' ib-story-card-lead':'')+(current?.id===event.id?' ib-story-card-selected':'')}>
          <InsightReaderMedia row={listMedia.get(event.lead?.id)} placement="list" featured={event.id===featuredImageId}/>
          <button className="ib-event" type="button" aria-current={current?.id===event.id?'true':undefined}
          ref={current?.id===event.id?selectedButton:null} onClick={()=>choose(event)}>
          <span className="ib-category">{event.topics.find(x=>x!=='Unclassified')||'News'}</span>
          <strong className="ib-story-headline">{event.insightRank}. {event.headline}</strong>
          <span className="ib-meta" data-top-story-rank={event.topStoryRank} data-insight-angle-count={event.distinctAngleCount}>Top Stories #{event.topStoryRank} · {event.distinctAngleCount} angles</span>
          <InsightRankPresence history={event.rankHistory}/>{event.indexedHistoricalCount>0&&<span className="ib-meta">{event.indexedHistoricalCount} earlier source{event.indexedHistoricalCount===1?'':'s'}</span>}
          <span className="ib-headline-angles">{event.rankedAngleEvidence.map(({evidence})=><InsightAngleLabel key={evidence.label} evidence={evidence} passive/>)}</span>
          <span className="ib-meta">{event.latest?.publishedAt?new Date(event.latest.publishedAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' · ':''}{event.visibleCount} {event.visibleCount===1?'report':'reports'}{(event.contextOnly||event.weak||event.continuity?.thread?.occurrences.length>1)&&<InsightQualification passive kind={event.weak?'warning':'related'}>{event.contextOnly?'Analysis / context':event.weak?'Limited coverage':'Related coverage'}</InsightQualification>}</span>
          
        </button></div>)}
      </section>
      <div className="ib-reader">
        <button className="ib-back" type="button" onClick={back}>← All stories</button>
        {threadNotice&&<InsightQualification kind="related">Showing related coverage after an edition update.</InsightQualification>}
        {resolved.state==='ambiguous' && <p role="status">Select an updated story.</p>}
        {resolved.state==='absent' && <p role="status">Story unavailable. Select another story.</p>}
        {current && <><InsightBriefingDetail mediaClock={mediaClock} publishedMedia={publishedMedia} showImages={showImages} summaryLimit={summaryLimit} timelineLimit={timelineLimit} event={current} view={view} setView={setView} headingRef={headingRef} historyHours={historyHours} observedAt={result?.retentionReferenceMs??initialObservedAt} eventsById={eventsById} onSelectOccurrence={id=>{const next=eventsById.get(id);if(next)choose(next,true);}}/>{current.related.length>0&&<section aria-label="Related occurrences"><h3>Related stories</h3>{current.related.flatMap(link=>{const other=eventsById.get(link.id);return other?[<button key={link.id} type="button" className="ib-event" onClick={()=>choose(other,true)}>{other.headline}<span className="ib-meta">{link.relation==='thread'?'Related reporting':'Related story'}</span></button>]:[];})}</section>}</>}
      </div>
    </div>
  </div>;
}
