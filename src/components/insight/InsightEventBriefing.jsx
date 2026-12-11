import InsightQualification from './InsightQualification.jsx';
import InsightAngleLabel from './InsightAngleLabel.jsx';
import {INSIGHT_RETENTION_HOURS} from '../../services/insightRetention.js';
import historyPolicy from '../../../config/insight_editorial_policy.json';
import React, {useMemo, useRef, useState, useLayoutEffect} from 'react';
import {buildEventBriefings, filterBriefings, resolveBriefingSelection} from '../../services/insightEventBriefing.js';
import InsightBriefingDetail from './InsightBriefingDetail.jsx';
import InsightReaderMedia from './InsightReaderMedia.jsx';
import {useInsightPublishedMedia} from '../../hooks/useInsightPublishedMedia.js';
import {principalStoryAngleEvidence} from '../../services/insightOverviewIntelligence.js';
import {assignInsightMedia} from '../../services/insightReaderPresentation.js';
import {INSIGHT_LANES, selectInsightLane} from '../../services/insightEventCatalog.js';
import '../../styles/InsightBriefing.css';
import '../../styles/InsightReaderTypography.css';

const options = (events,key) => [...new Set(events.flatMap(event=>event[key]))].sort((a,b)=>a.localeCompare(b));
// Save the full scroll chain: the shell and page can both scroll on phones.
function storyScrollChain(list) {
  const owners=[];
  for(let el=list;el;el=el.parentElement){
    if(/^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY)) owners.push(el);
  }
  const documentOwner=document.scrollingElement;
  if(documentOwner&&!owners.includes(documentOwner))owners.push(documentOwner);
  return owners;
}
function restoreStoryScroll(saved) {
  if(!saved)return;
  for(const {owner,top} of saved.positions){
    if(owner.isConnected)owner.scrollTop=top;
  }
  // Media layout and scroll clamping can change the saved absolute offsets.
  // Correct against the original clicked card's viewport position instead.
  const button=saved.button;
  if(!button?.isConnected||!button.getClientRects().length)return;
  let delta=button.getBoundingClientRect().top-saved.y;
  for(const owner of storyScrollChain(button)){
    if(Math.abs(delta)<1)break;
    if(owner.scrollHeight<=owner.clientHeight)continue;
    const before=owner.scrollTop;
    owner.scrollTop=before+delta;
    delta=button.getBoundingClientRect().top-saved.y;
  }
}
export default function InsightEventBriefing({result}) {
  const [initialObservedAt] = useState(()=>Date.now());
  const events = useMemo(()=>buildEventBriefings(result),[result]);
  const eventsById=useMemo(()=>new Map(events.map(event=>[event.id,event])),[events]);
  const anchorFor = event => event ? {id:event.id,storyId:event.continuity?.id,threadId:event.continuity?.thread?.id,memberIds:event.memberIds,memberUrls:event.memberUrls} : null;
  const [selectionState,setSelectionState] = useState(()=>({events,anchor:anchorFor(events[0])}));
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
  const [briefingMode,setBriefingMode]=useState('balanced');
  const [place,setPlace] = useState('');
  const [kind,setKind]=useState('');
  const [windowState,setWindowState] = useState({key:'',count:0});
  const [detailOpen,setDetailOpen] = useState(false);
  const [threadNotice,setThreadNotice]=useState(false);
  const listRef = useRef(null);
  const scrollRef = useRef(null);
  const focusBack = useRef(false);
  const readerEntry = useRef(false);
  const headingRef=useRef(null);
  const hasFacet = Boolean(query.trim() || category || region || place || kind || sort !== 'rank');
  const filtered = useMemo(()=>filterBriefings(selectInsightLane(events,lane,hasFacet,briefingMode),query,category,region,sort)
    .filter(event => (!place || event.places.includes(place))&&(!kind||event.reportKinds.includes(kind))),[events,lane,hasFacet,query,category,region,sort,place,kind,briefingMode]);
  const pageSize = result?.parents?.length || events.length;
  const windowKey = JSON.stringify([lane,query,category,region,place,kind,sort,briefingMode]);
  const windowCount = windowState.key === windowKey ? Math.max(pageSize,windowState.count) : pageSize;
  const displayed = useMemo(()=>filtered.slice(0,windowCount),[filtered,windowCount]);
  const listMedia=useMemo(()=>showImages?assignInsightMedia(displayed.filter(event=>event.leadMatchesHeadline).map(event=>event.lead),mediaClock,publishedMedia):new Map(),[displayed,showImages,publishedMedia,mediaClock]);
  const featuredImageId=useMemo(()=>displayed.find(event=>event.featured&&listMedia.has(event.lead?.id))?.id,[displayed,listMedia]);
  const categories = useMemo(()=>options(events,'topics'),[events]);
  const regions = useMemo(()=>options(events,'regions'),[events]);
  const places = useMemo(()=>options(events,'places'),[events]);
  const kinds=useMemo(()=>options(events,'reportKinds'),[events]);
  const resolved = useMemo(()=>resolveBriefingSelection(events,selection),[events,selection]);
  const current = resolved.event;
  // Adjust selection only when a new edition arrives, not from an effect.
  // Retain the previous anchor if no unique successor exists.
  if(selectionState.events !== events) {
    setSelectionState({events,anchor:current ? anchorFor(current) : selection});
    setThreadNotice(resolved.state==='thread-retained');
  }
  useLayoutEffect(()=>{
    if(!window.matchMedia('(max-width:720px)').matches)return;
    let frame=0,second=0;
    if(!detailOpen && focusBack.current){
      const saved=scrollRef.current;
      focusBack.current=false;
      saved?.button?.focus({preventScroll:true});
      restoreStoryScroll(saved);
      frame=requestAnimationFrame(()=>{
        restoreStoryScroll(saved);
        second=requestAnimationFrame(()=>restoreStoryScroll(saved));
      });
    }else if(detailOpen&&readerEntry.current){
      readerEntry.current=false;
      const heading=headingRef.current;
      const top=()=>{
        for(const owner of storyScrollChain(heading))owner.scrollTop=0;
      };
      heading?.focus({preventScroll:true});
      top();
      frame=requestAnimationFrame(()=>{
        top();
        second=requestAnimationFrame(top);
      });
    }
    return()=>{cancelAnimationFrame(frame);cancelAnimationFrame(second);};
  },[detailOpen,current?.id]);
  const choose = (event,button) => {
    if(!detailOpen&&button){
      scrollRef.current={
        button,y:button.getBoundingClientRect().top,
        positions:storyScrollChain(button).map(owner=>({owner,top:owner.scrollTop}))
      };
    }
    readerEntry.current=true;
    setSelectionState({events,anchor:anchorFor(event)});
    setView('Overview'); setDetailOpen(true);setThreadNotice(false);
  };
  const back = () => {focusBack.current=true;setDetailOpen(false);};
  return <div className={'ib-root'+(detailOpen?' ib-detail-open':'')} data-reading-size={readingSize} data-insight-briefing>
    <nav className="ib-lanes" aria-label="Insight reading scope">
      {INSIGHT_LANES.map(item=><button key={item.id} type="button" aria-pressed={lane===item.id} onClick={()=>setLane(item.id)}>{item.label}</button>)}
      <details className="ib-reading-options"><summary>Reading options</summary><div className="ib-reading-controls">
      <label className="ib-place">Text size<select aria-label="Text size" value={readingSize} onChange={e=>setReadingSize(e.target.value)}><option value="compact">Compact</option><option value="standard">Standard</option><option value="large">Large</option></select></label>
      <label className="ib-place">Images<select aria-label="Images" value={showImages?'on':'off'} onChange={e=>setShowImages(e.target.value==='on')}><option value="on">Show</option><option value="off">Hide</option></select></label>
      <label className="ib-place">Summary<select aria-label="Summary" value={summaryLimit} onChange={e=>setSummaryLimit(Number(e.target.value))}><option value={2}>Brief</option><option value={4}>Expanded</option></select></label>
      <label className="ib-place">Timeline entries<select aria-label="Timeline entries" value={timelineLimit} onChange={e=>setTimelineLimit(Number(e.target.value))}><option value={1}>1</option><option value={3}>3</option><option value={5}>5</option></select></label>
      <label className="ib-place">Briefing style<select aria-label="Briefing style" value={briefingMode} onChange={e=>setBriefingMode(e.target.value)}><option value="balanced">Balanced</option><option value="featured">Featured</option></select></label>
      <label className="ib-place">History window<select value={historyHours} onChange={e=>setHistoryHours(Number(e.target.value))}>{historyPolicy.storyHistoryWindowOptionsHours.filter(hours=>hours<=INSIGHT_RETENTION_HOURS).map(hours=><option key={hours} value={hours}>{hours}h</option>)}</select></label>
      <label className="ib-place">Reporting type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option>{kinds.map(x=><option key={x}>{x}</option>)}</select></label>
      {places.length>0 && <label className="ib-place">Mentioned place<select value={place} onChange={e=>setPlace(e.target.value)}><option value="">Any place</option>{places.map(x=><option key={x}>{x}</option>)}</select></label>}
      </div></details>
    </nav>
    <div className="ib-toolbar">
      <label>Search stories<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label>Topic<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All topics</option>{categories.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Feed region<select value={region} onChange={e=>setRegion(e.target.value)}><option value="">All regions</option>{regions.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Sort<select value={sort} onChange={e=>setSort(e.target.value)}><option value="rank">Relevance</option><option value="latest">Latest report</option><option value="coverage">Coverage</option></select></label>
    </div>
    <div className="ib-layout">
      <section className="ib-list" aria-label="Ranked events" ref={listRef}>
        <h2>Stories <span className="ib-meta">{filtered.length} of {events.length}</span></h2>
        <p className="ib-meta">{lane==='briefing'&&!hasFacet?(briefingMode==='balanced'?'Today’s briefing':'Featured stories'):'Explore stories'}</p>
        {!Array.isArray(result?.rankedParents) && <InsightQualification>Only featured stories are available in this edition.</InsightQualification>}
        {!filtered.length && <p>No events match the selected filters.</p>}
        {displayed.map(event=><div key={event.id} className={'ib-story-card'+(event.id===featuredImageId?' ib-story-card-lead':'')+(current?.id===event.id?' ib-story-card-selected':'')}>
          <InsightReaderMedia row={listMedia.get(event.lead?.id)} placement="list" featured={event.id===featuredImageId}/>
          <button className="ib-event" type="button" aria-current={current?.id===event.id?'true':undefined}
          onClick={e=>choose(event,e.currentTarget)}>
          <span className="ib-category">{event.topics.find(x=>x!=='Unclassified')||'News'}</span>
          <strong className="ib-story-headline">{event.headline}</strong>
          <InsightAngleLabel evidence={principalStoryAngleEvidence(event)} passive/>
          <span className="ib-meta">{event.latest?.publishedAt?new Date(event.latest.publishedAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' · ':''}{event.visibleCount} {event.visibleCount===1?'report':'reports'}{(event.contextOnly||event.weak||event.continuity?.thread?.occurrences.length>1)&&<InsightQualification passive kind={event.weak?'warning':'related'}>{event.contextOnly?'Analysis / context':event.weak?'Limited coverage':'Related coverage'}</InsightQualification>}</span>
          
        </button></div>)}
        {displayed.length<filtered.length && <button type="button" onClick={()=>setWindowState({key:windowKey,count:windowCount+pageSize})}>Show more ({filtered.length-displayed.length} remaining)</button>}
      </section>
      <div className="ib-reader">
        <button className="ib-back" type="button" onClick={back}>← All stories</button>
        {threadNotice&&<InsightQualification kind="related">Showing related coverage after an edition update.</InsightQualification>}
        {resolved.state==='ambiguous' && <p role="status">Select an updated story.</p>}
        {resolved.state==='absent' && <p role="status">Story unavailable. Select another story.</p>}
        {current && !filtered.includes(current) && <InsightQualification>Selected story is outside current filters.</InsightQualification>}
        {current && <><InsightBriefingDetail mediaClock={mediaClock} publishedMedia={publishedMedia} showImages={showImages} summaryLimit={summaryLimit} timelineLimit={timelineLimit} event={current} view={view} setView={setView} headingRef={headingRef} historyHours={historyHours} observedAt={result?.retentionReferenceMs??initialObservedAt} eventsById={eventsById} onSelectOccurrence={id=>{const next=eventsById.get(id);if(next)choose(next);}}/>{current.related.length>0&&<section aria-label="Related occurrences"><h3>Related stories</h3>{current.related.flatMap(link=>{const other=events.find(event=>event.id===link.id);return other?[<button key={link.id} type="button" className="ib-event" onClick={()=>choose(other)}>{other.headline}<span className="ib-meta">{link.relation==='thread'?'Related reporting':'Related story'}</span></button>]:[];})}</section>}</>}
      </div>
    </div>
  </div>;
}
