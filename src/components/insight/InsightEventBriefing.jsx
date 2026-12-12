import {useNews} from '../../context/NewsContext.jsx';
import {getSettings} from '../../utils/storage.js';
import {fingerprintPreference} from '../../services/sectionRefreshState.js';
import {chooseInsightRankAuthority} from '../../services/insightRankAuthority.js';
import {sectionPreferenceKey} from '../../data/orchestrator/appSectionsRequest.js';
import {selectRankedInsightStories} from '../../services/insightRankedSelection.js';
import {INSIGHT_RANK_POLICY} from '../../services/insightRankAuthority.js';
import InsightQualification from './InsightQualification.jsx';
import InsightAngleLabel from './InsightAngleLabel.jsx';
import {INSIGHT_RETENTION_HOURS} from '../../services/insightRetention.js';
import historyPolicy from '../../../config/insight_editorial_policy.json';
import React, {useMemo, useRef, useState, useEffect} from 'react';
import {buildEventBriefings, filterBriefings, resolveBriefingSelection} from '../../services/insightEventBriefing.js';
import InsightBriefingDetail from './InsightBriefingDetail.jsx';
import InsightReaderMedia from './InsightReaderMedia.jsx';
import {useInsightPublishedMedia} from '../../hooks/useInsightPublishedMedia.js';
import {assignInsightMedia} from '../../services/insightReaderPresentation.js';
import {INSIGHT_LANES, selectInsightLane} from '../../services/insightEventCatalog.js';
import '../../styles/InsightBriefing.css';
import '../../styles/InsightReaderTypography.css';

const options = (events,key) => [...new Set(events.flatMap(event=>event[key]))].sort((a,b)=>a.localeCompare(b));
export default function InsightEventBriefing({result}) {
  const [initialObservedAt] = useState(()=>Date.now());
  const news=useNews();
  const preferenceFingerprint=fingerprintPreference(sectionPreferenceKey(getSettings()));
  const liveAuthority=news?.envelope?.data?.insightRankAuthority;
  const cachedAuthority=result?.topStoriesAuthority;
  const authority=chooseInsightRankAuthority(liveAuthority,cachedAuthority,news?.newsData?.frontPage,preferenceFingerprint);
  const allEvents = useMemo(()=>buildEventBriefings(result),[result]);
  const rankClock=result?.retentionReferenceMs??initialObservedAt;
  const events=useMemo(()=>selectRankedInsightStories(allEvents,authority,Math.max(rankClock,authority?.rankedAt||0)),[allEvents,authority,rankClock]);
  const eventsById=useMemo(()=>new Map(allEvents.map(event=>[event.id,event])),[allEvents]);
  const anchorFor = event => event ? {id:event.id,rankedAnchorUrl:event.rankedAnchorUrl,storyId:event.continuity?.id,threadId:event.continuity?.thread?.id,memberIds:event.memberIds,memberUrls:event.memberUrls} : null;
  const [selectionState,setSelectionState] = useState(()=>({events,anchor:anchorFor(events[0]),contextRoot:null}));
  const selection = selectionState.anchor;
  const [view,setView] = useState('Overview');
  const [showImages,setShowImages]=useState(true);
  const [readingSize,setReadingSize]=useState('standard');
  const [summaryLimit,setSummaryLimit]=useState(2);
  const [timelineLimit,setTimelineLimit]=useState(3);
  const publishedMedia=useInsightPublishedMedia(showImages,result);
  const mediaClock=result?.retentionReferenceMs??initialObservedAt;
  const [historyHours,setHistoryHours]=useState(INSIGHT_RETENTION_HOURS);
  const [query,setQuery] = useState('');
  const [category,setCategory] = useState('');
  const [region,setRegion] = useState('');
  const [sort,setSort] = useState('rank');
  const [lane,setLane] = useState('briefing');
  const [place,setPlace] = useState('');
  const [kind,setKind]=useState('');
  const [detailOpen,setDetailOpen] = useState(false);
  const [threadNotice,setThreadNotice]=useState(false);
  const listRef = useRef(null);
  const selectedButton = useRef(null);
  const scrollRef = useRef(0);
  const focusBack = useRef(false);
  const headingRef=useRef(null);
  const hasFacet = Boolean(query.trim() || category || region || place || kind || sort !== 'rank');
  const filtered = useMemo(()=>filterBriefings(selectInsightLane(events,lane,hasFacet,'featured'),query,category,region,sort)
    .filter(event => (!place || event.places.includes(place))&&(!kind||event.reportKinds.includes(kind))),[events,lane,hasFacet,query,category,region,sort,place,kind]);
  const displayed=filtered;
  const listMedia=useMemo(()=>showImages?assignInsightMedia(displayed.filter(event=>event.leadMatchesHeadline).map(event=>event.lead),mediaClock,publishedMedia):new Map(),[displayed,showImages,publishedMedia,mediaClock]);
  const featuredImageId=useMemo(()=>displayed.find(event=>event.featured&&listMedia.has(event.lead?.id))?.id,[displayed,listMedia]);
  const categories = useMemo(()=>options(events,'topics'),[events]);
  const regions = useMemo(()=>options(events,'regions'),[events]);
  const places = useMemo(()=>options(events,'places'),[events]);
  const kinds=useMemo(()=>options(events,'reportKinds'),[events]);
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
    <nav className="ib-lanes" aria-label="Insight reading scope">
      {INSIGHT_LANES.map(item=><button key={item.id} type="button" aria-pressed={lane===item.id} onClick={()=>setLane(item.id)}>{item.id==='all'?'All selected':item.label}</button>)}
      <details className="ib-reading-options"><summary>Reading options</summary><div className="ib-reading-controls">
      <label className="ib-place">Text size<select aria-label="Text size" value={readingSize} onChange={e=>setReadingSize(e.target.value)}><option value="compact">Compact</option><option value="standard">Standard</option><option value="large">Large</option></select></label>
      <label className="ib-place">Images<select aria-label="Images" value={showImages?'on':'off'} onChange={e=>setShowImages(e.target.value==='on')}><option value="on">Show</option><option value="off">Hide</option></select></label>
      <label className="ib-place">Summary<select aria-label="Summary" value={summaryLimit} onChange={e=>setSummaryLimit(Number(e.target.value))}><option value={2}>Brief</option><option value={4}>Expanded</option></select></label>
      <label className="ib-place">Timeline entries<select aria-label="Timeline entries" value={timelineLimit} onChange={e=>setTimelineLimit(Number(e.target.value))}><option value={1}>1</option><option value={3}>3</option><option value={5}>5</option></select></label>
      <label className="ib-place">History window<select value={historyHours} onChange={e=>setHistoryHours(Number(e.target.value))}>{historyPolicy.storyHistoryWindowOptionsHours.filter(hours=>hours<=INSIGHT_RETENTION_HOURS).map(hours=><option key={hours} value={hours}>{hours}h</option>)}</select></label>
      <label className="ib-place">Reporting type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option>{kinds.map(x=><option key={x}>{x}</option>)}</select></label>
      {places.length>0 && <label className="ib-place">Mentioned place<select value={place} onChange={e=>setPlace(e.target.value)}><option value="">Any place</option>{places.map(x=><option key={x}>{x}</option>)}</select></label>}
      </div></details>
    </nav>
    <div className="ib-toolbar">
      <label>Search stories<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label>Topic<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All topics</option>{categories.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Feed region<select value={region} onChange={e=>setRegion(e.target.value)}><option value="">All regions</option>{regions.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Sort<select value={sort} onChange={e=>setSort(e.target.value)}><option value="rank">Top Stories rank</option><option value="latest">Latest report</option><option value="coverage">Coverage</option></select></label>
    </div>
    <div className="ib-layout">
      <section className="ib-list" aria-label="Ranked events" ref={listRef}>
        <h2>Top {INSIGHT_RANK_POLICY.storyLimit} Insight <span className="ib-meta">{filtered.length} of {events.length}</span></h2>
        <p className="ib-meta">From the Top {INSIGHT_RANK_POLICY.candidateLimit} ranked news stories · {authority?.rows?.length??0} ranked candidates</p>
        {!authority&&<InsightQualification kind="warning">Top Stories ranking is not yet available. Source reports are retained for the next shared edition.</InsightQualification>}
        {!Array.isArray(result?.rankedParents) && <InsightQualification>Only featured stories are available in this edition.</InsightQualification>}
        {!filtered.length && authority&&<p>{events.length?'No selected stories match the filters.':'No multi-angle stories identified in this edition.'}</p>}
        {displayed.map(event=><div key={event.id} className={'ib-story-card'+(event.id===featuredImageId?' ib-story-card-lead':'')+(current?.id===event.id?' ib-story-card-selected':'')}>
          <InsightReaderMedia row={listMedia.get(event.lead?.id)} placement="list" featured={event.id===featuredImageId}/>
          <button className="ib-event" type="button" aria-current={current?.id===event.id?'true':undefined}
          ref={current?.id===event.id?selectedButton:null} onClick={()=>choose(event)}>
          <span className="ib-category">{event.topics.find(x=>x!=='Unclassified')||'News'}</span>
          <strong className="ib-story-headline">{event.insightRank}. {event.headline}</strong>
          <span className="ib-meta" data-top-story-rank={event.topStoryRank} data-insight-angle-count={event.distinctAngleCount}>Top Stories #{event.topStoryRank} · {event.distinctAngleCount} angles</span>
          <span className="ib-headline-angles">{event.rankedAngleEvidence.map(({evidence})=><InsightAngleLabel key={evidence.label} evidence={evidence} passive/>)}</span>
          <span className="ib-meta">{event.latest?.publishedAt?new Date(event.latest.publishedAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' · ':''}{event.visibleCount} {event.visibleCount===1?'report':'reports'}{(event.contextOnly||event.weak||event.continuity?.thread?.occurrences.length>1)&&<InsightQualification passive kind={event.weak?'warning':'related'}>{event.contextOnly?'Analysis / context':event.weak?'Limited coverage':'Related coverage'}</InsightQualification>}</span>
          
        </button></div>)}
      </section>
      <div className="ib-reader">
        <button className="ib-back" type="button" onClick={back}>← All stories</button>
        {threadNotice&&<InsightQualification kind="related">Showing related coverage after an edition update.</InsightQualification>}
        {resolved.state==='ambiguous' && <p role="status">Select an updated story.</p>}
        {resolved.state==='absent' && <p role="status">Story unavailable. Select another story.</p>}
        {current && !filtered.includes(current) && <InsightQualification>Selected story is outside current filters.</InsightQualification>}
        {current && <><InsightBriefingDetail mediaClock={mediaClock} publishedMedia={publishedMedia} showImages={showImages} summaryLimit={summaryLimit} timelineLimit={timelineLimit} event={current} view={view} setView={setView} headingRef={headingRef} historyHours={historyHours} observedAt={result?.retentionReferenceMs??initialObservedAt} eventsById={eventsById} onSelectOccurrence={id=>{const next=eventsById.get(id);if(next)choose(next,true);}}/>{current.related.length>0&&<section aria-label="Related occurrences"><h3>Related stories</h3>{current.related.flatMap(link=>{const other=eventsById.get(link.id);return other?[<button key={link.id} type="button" className="ib-event" onClick={()=>choose(other,true)}>{other.headline}<span className="ib-meta">{link.relation==='thread'?'Related reporting':'Related story'}</span></button>]:[];})}</section>}</>}
      </div>
    </div>
  </div>;
}
