import React, {useMemo, useRef, useState, useEffect} from 'react';
import {buildEventBriefings, filterBriefings, resolveBriefingSelection} from '../../services/insightEventBriefing.js';
import InsightBriefingDetail from './InsightBriefingDetail.jsx';
import '../../styles/InsightBriefing.css';

const options = (events,key) => [...new Set(events.flatMap(event=>event[key]))].sort((a,b)=>a.localeCompare(b));
export default function InsightEventBriefing({result}) {
  const events = useMemo(()=>buildEventBriefings(result),[result]);
  const anchorFor = event => event ? {id:event.id,memberIds:event.memberIds} : null;
  const [selectionState,setSelectionState] = useState(()=>({events,anchor:anchorFor(events[0])}));
  const selection = selectionState.anchor;
  const [view,setView] = useState('Overview');
  const [query,setQuery] = useState('');
  const [category,setCategory] = useState('');
  const [region,setRegion] = useState('');
  const [sort,setSort] = useState('rank');
  const [detailOpen,setDetailOpen] = useState(false);
  const listRef = useRef(null);
  const selectedButton = useRef(null);
  const scrollRef = useRef(0);
  const focusBack = useRef(false);
  const headingRef=useRef(null);
  const filtered = useMemo(()=>filterBriefings(events,query,category,region,sort),[events,query,category,region,sort]);
  const categories = useMemo(()=>options(events,'categories'),[events]);
  const regions = useMemo(()=>options(events,'regions'),[events]);
  const resolved = useMemo(()=>resolveBriefingSelection(events,selection),[events,selection]);
  const current = resolved.event;
  // Adjust selection only when a new edition arrives, not from an effect.
  // Retain the previous anchor if no unique successor exists.
  if(selectionState.events !== events) {
    setSelectionState({events,anchor:current ? anchorFor(current) : selection});
  }
  useEffect(()=>{
    if(!detailOpen && focusBack.current) {
      focusBack.current=false;
      if(listRef.current) listRef.current.scrollTop=scrollRef.current;
      selectedButton.current?.focus({preventScroll:true});
    }else if(detailOpen&&window.matchMedia('(max-width:720px)').matches){
      headingRef.current?.focus({preventScroll:true});
    }
  },[detailOpen]);
  const choose = event => {
    scrollRef.current=listRef.current?.scrollTop || 0;
    setSelectionState({events,anchor:anchorFor(event)});
    setView('Overview'); setDetailOpen(true);
  };
  const back = () => {focusBack.current=true;setDetailOpen(false);};
  return <div className={'ib-root'+(detailOpen?' ib-detail-open':'')} data-insight-briefing>
    <div className="ib-toolbar">
      <label>Search events<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label>Topic<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All topics</option>{categories.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Region<select value={region} onChange={e=>setRegion(e.target.value)}><option value="">All regions</option>{regions.map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Sort<select value={sort} onChange={e=>setSort(e.target.value)}><option value="rank">Relevance</option><option value="latest">Latest report</option><option value="coverage">Coverage</option></select></label>
    </div>
    <div className="ib-layout">
      <section className="ib-list" aria-label="Ranked events" ref={listRef}>
        <h2>Events <span className="ib-meta">{filtered.length} of {events.length}</span></h2>
        {!filtered.length && <p>No events match the selected filters.</p>}
        {filtered.map(event=><button className="ib-event" type="button" key={event.id} aria-current={current?.id===event.id?'true':undefined}
          ref={current?.id===event.id?selectedButton:null} onClick={()=>choose(event)}>
          <strong>{event.headline}</strong>
          {event.latest && <span className="ib-meta">{new Date(event.latest.publishedAt).toLocaleString()}</span>}
          <span className="ib-meta">{event.visibleCount} reports · {event.publisherCount} publisher families</span>
          {event.weak && <span className="ib-meta">Limited coverage</span>}
        </button>)}
      </section>
      <div className="ib-reader">
        <button className="ib-back" type="button" onClick={back}>← Back to events</button>
        {resolved.state==='ambiguous' && <p role="status">The selected event overlaps several updated clusters. Select a current event to continue.</p>}
        {resolved.state==='absent' && <p role="status">The selected event is not present in this edition. Select a current event to continue.</p>}
        {current && !filtered.includes(current) && <p role="status">Selected event is outside the current filters.</p>}
        {current && <InsightBriefingDetail event={current} view={view} setView={setView} headingRef={headingRef}/>}
      </div>
    </div>
  </div>;
}
