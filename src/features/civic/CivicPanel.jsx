import React,{useState} from 'react';
import {civicPlannerItem} from './civicService.js';
import {civicStatus} from './civicProjection.js';
import './CivicPanel.css';
const LABELS={road:'Traffic',power:'Electricity',water:'Water',transport:'Transport',weather:'Weather',education:'Education',health:'Public health',safety:'Public safety',municipal:'Public services'};
function formatWindow(w,timezone){
 const day=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,day:'numeric',month:'short',year:'numeric'});
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hour12:true});
 const a=day.format(w.startAt),b=day.format(w.precision==='day'?w.endAt-1:w.endAt);
 return w.precision==='day'?(a===b?a:a+' – '+b)+' · time not stated':a+' · '+clock.format(w.startAt)+' – '+(a===b?'':b+' · ')+clock.format(w.endAt);
}
function NoticeCard({row,now,onAddToPlan}){
 const [saved,setSaved]=useState('');
 const native=Boolean(row.kind&&row.cityId);
 const timezone=row.timezone||(row.city==='Chennai'?'Asia/Kolkata':'Asia/Muscat');
 const windows=native?row.impactWindows||[]:[];
 const source= row.url||row.link;
 let href=null;try{const u=new URL(source);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)href=u.href;}catch{/* Keep the source link hidden if it is not a usable URL. */}
 return <article className="modern-card civic-v2-card">
  <div className="civic-v2-meta"><span className="ua-badge type-civic">{LABELS[row.kind]|| (row.category==='weather_alerts'?'Weather':'Civic notice')}</span><span>{row.city||row.locationCanonical||row.location||''}</span>{native&&<span>{civicStatus(row,now)}</span>}</div>
  <h3 className="modern-card__title">{row.title}</h3>
  {(row.description||row.summary)&&<p className="civic-v2-description">{String(row.description||row.summary)}</p>}
  {native&&row.partialTiming?.length>0&&<p className="ua-source-context">Reported timing: {row.partialTiming.join(' · ')} (other times not stated)</p>}
  {native&&row.areas?.length>0&&<p className="civic-v2-areas"><strong>Affected areas: </strong>{row.areas.join(', ')}</p>}
  {windows.length>0&&<div className="civic-v2-windows">{windows.map((w,i)=><div key={i}><strong>{formatWindow(w,timezone)}</strong>{w.areas?.length>0&&<span>{w.areas.join(', ')}</span>}{w.segment&&<span>{w.segment}</span>}</div>)}</div>}
  {native&&row.scheduleSource?.source&&<p className="ua-source-context">Schedule: {row.scheduleSource.source}</p>}
  {native&&!windows.length&&row.relatedEventStartAt&&<p className="ua-source-context">Related event: {new Intl.DateTimeFormat('en-GB',{timeZone:timezone,day:'numeric',month:'short'}).format(row.relatedEventStartAt)}. Restriction timing not stated.</p>}
  {!native&&(row.eventDateKey||row.date)&&<p className="ua-source-context">{row.eventDateKey||row.date}</p>}
  <div className="civic-v2-footer"><span className="ua-source-context">{row.source||'Public notice'}</span>{native&&row.sources?.length>1&&<details className="ua-source-context"><summary>{row.sources.length} reports</summary>{row.sources.map((source,i)=>{let url;try{const u=new URL(source.url);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)url=u.href;}catch{/* Ignore malformed optional links. */}return url&&<div key={i}><a href={url} target="_blank" rel="noopener noreferrer">{source.source||'Report'}</a></div>;})}</details>}{href&&<a href={href} target="_blank" rel="noopener noreferrer" className="ua-source-link">Details ↗</a>}{onAddToPlan&&<button type="button" className="ua-cal-btn" onClick={()=>{const item=native?civicPlannerItem(row):row;const result=onAddToPlan(item,item.eventDateKey||item.date);setSaved(result?.ok===true?'Saved':'Save failed');}}>{saved||'+ Plan'}</button>}</div>
 </article>;
}
export function CivicPanel({items,state,channel,onAddToPlan,emptyMessage}){
 const [filter,setFilter]=useState('all');
 const types=[...new Set(items.map(r=>r.kind||'legacy'))];
 const selected=types.includes(filter)?filter:'all';
 const visible=selected==='all'?items:items.filter(r=>(r.kind||'legacy')===selected);
 return <section className="civic-v2-panel" aria-label={channel==='alerts'?'City alerts':'Civic notices'}>
  <div className="civic-v2-toolbar"><span>{items.length} notices</span><label>Type <select aria-label="Notice type" value={selected} onChange={e=>setFilter(e.target.value)}><option value="all">All</option>{types.map(t=><option key={t} value={t}>{LABELS[t]||'Other notices'}</option>)}</select></label><button className="btn btn--secondary" type="button" onClick={state.refresh}>{state.loading?'Refreshing…':'Refresh notices'}</button></div>
  {state.errors.length>0&&<p className="ua-source-context" role="status">Some updates are unavailable. Showing available notices.</p>}
  {visible.length?<div className="civic-v2-grid">{visible.map((row,i)=><NoticeCard key={row.id||row.link||i} row={row} now={state.now} onAddToPlan={onAddToPlan}/>)}</div>:<div className="modern-card empty-state"><p>{state.loading?'Loading city notices…':emptyMessage||'No current notices found. This does not mean all services are unaffected.'}</p></div>}
 </section>;
}
