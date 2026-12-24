import {findPlace} from '../../services/upAheadPlaces.js';
import React from 'react';
import {civicPlannerItem} from './civicService.js';
import {civicStatus} from './civicProjection.js';
import PlanButton from '../../components/planner/PlanButton.jsx';
import PlannableCard,{PlanMenuButton} from '../../components/planner/PlannableCard.jsx';
import {useShowMore} from '../../components/up-ahead/ShowMore.jsx';
import UpAheadRelatedListings from '../../components/up-ahead/UpAheadRelatedListings.jsx';
import './CivicPanel.css';
const LABELS={road:'Traffic',power:'Electricity',water:'Water',transport:'Transport',weather:'Weather',education:'Education',health:'Public health',safety:'Public safety',municipal:'Public services'};
function formatWindow(w,timezone){
 const day=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,day:'numeric',month:'short',year:'numeric'});
 const clock=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hour12:true});
 const a=day.format(w.startAt),b=day.format(w.precision==='day'?w.endAt-1:w.endAt);
 return w.precision==='day'?(a===b?a:a+' – '+b)+' · time not stated':a+' · '+clock.format(w.startAt)+' – '+(a===b?'':b+' · ')+clock.format(w.endAt);
}
const COVERAGE={checking:'Checking sources',checked:'Sources checked',partial:'Some sources not confirmed',earlier:'Source freshness not confirmed',unconfirmed:'Sources not checked'};
const SOURCE={available:'Checked · returned reports',empty:'Checked · returned no reports',unavailable:'Unavailable',unchecked:'Not checked',stale:'Check overdue'};
const untilText=(row,timezone)=>[row.severity&&row.severity!=='Unknown'&&row.severity+' severity',
 row.datePrecision==='time'&&row.eventEndAt&&'Until '+localTime(new Date(row.eventEndAt),timezone)].filter(Boolean).join(' · ');
const localTime=(n,timezone)=>n?new Intl.DateTimeFormat('en-GB',{timeZone:timezone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}).format(n):'';
function Coverage({cities}){
 return <div className="civic-v2-coverage" aria-label="City source freshness">
  {cities.map(city=><details className="ua-source-context" key={city.id}>
   <summary>{city.name}: {COVERAGE[city.status]}</summary>
   {city.publishedAt&&<p>Snapshot published <time dateTime={new Date(city.publishedAt).toISOString()}>{localTime(city.publishedAt,city.timezone)}</time></p>}
   {city.sources.length>0&&<ul>{city.sources.map(source=><li key={source.id}>{source.name}: {SOURCE[source.state]}{source.checkedAt?' · '+localTime(source.checkedAt,city.timezone):''}{source.state==='unavailable'&&source.lastSuccessAt?' · Last successful check '+localTime(source.lastSuccessAt,city.timezone):''}</li>)}</ul>}
  </details>)}
 </div>;
}
export function NoticeCard({row,now,onAddToPlan}){
 const native=Boolean(row.kind&&row.cityId);
 const planItem=onAddToPlan&&(!native||!['resolved','postponed'].includes(row.status))?(native?civicPlannerItem(row):row):null;
 const timezone=row.timezone||(findPlace(row.city)?.country==='Oman'?'Asia/Muscat':'Asia/Kolkata');
 const windows=native?row.impactWindows||[]:[];
 const source= row.url||row.link;
 let href=null;try{const u=new URL(source);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)href=u.href;}catch{/* Keep the source link hidden if it is not a usable URL. */}
 return <PlannableCard item={planItem} onAddToPlan={onAddToPlan} footer={false}><article className="modern-card civic-v2-card">
  <div className="civic-v2-meta"><span className="ua-badge type-civic">{LABELS[row.kind]|| (row.category==='weather_alerts'?'Weather':'Civic notice')}</span><span>{row.city||row.locationCanonical||row.location||''}</span>{native&&<span>{civicStatus(row,now)}</span>}</div>
  {native&&row.updatedAt&&<p className="ua-source-context">{row.updateKind==='reinstated'?'Reinstated':row.updateKind==='revised'?'Notice updated':row.status==='postponed'?'Postponement reported':'Cancellation or lifting reported'} · {localTime(row.updatedAt,timezone)}</p>}
  <h3 className="modern-card__title">{row.title}</h3>
  {(row.description||row.summary)&&<p className="civic-v2-description">{String(row.description||row.summary)}</p>}
  {native&&row.partialTiming?.length>0&&<p className="ua-source-context">Reported timing: {row.partialTiming.join(' · ')} (other times not stated)</p>}
  {native&&row.areas?.length>0&&<p className="civic-v2-areas"><strong>Affected areas: </strong>{row.areas.join(', ')}</p>}
  {windows.length>0&&<div className="civic-v2-windows">{windows.map((w,i)=><div key={i}><strong>{formatWindow(w,timezone)}</strong>{w.areas?.length>0&&<span>{w.areas.join(', ')}</span>}{w.segment&&<span>{w.segment}</span>}</div>)}</div>}
  {native&&row.scheduleSource?.source&&<p className="ua-source-context">Schedule: {row.scheduleSource.source}</p>}
  {native&&!windows.length&&row.relatedEventStartAt&&<p className="ua-source-context">Related event: {new Intl.DateTimeFormat('en-GB',{timeZone:timezone,day:'numeric',month:'short'}).format(row.relatedEventStartAt)}. Restriction timing not stated.</p>}
  {!native&&(row.eventDateKey||row.date)&&<p className="ua-source-context">{row.eventDateKey||row.date}</p>}
  {!native&&untilText(row,timezone)&&<p className="ua-source-context"><strong>{untilText(row,timezone)}</strong></p>}
  {row.groupedListings&&<UpAheadRelatedListings item={row}/>}
  <div className="civic-v2-footer"><span className="ua-source-context">{row.source||'Public notice'}</span>{native&&row.sources?.length>1&&<details className="ua-source-context"><summary>{row.sources.length} reports</summary>{row.sources.map((source,i)=>{let url;try{const u=new URL(source.url);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)url=u.href;}catch{/* Ignore malformed optional links. */}return url&&<div key={i}><a href={url} target="_blank" rel="noopener noreferrer">{source.source||'Report'}</a></div>;})}</details>}{href&&<a href={href} target="_blank" rel="noopener noreferrer" className="ua-source-link">Details ↗</a>}{planItem&&<><PlanButton item={planItem} onAddToPlan={onAddToPlan}/><PlanMenuButton item={planItem}/></>}</div>
 </article></PlannableCard>;
}
export function CivicPanel({items,filtered=false,state,channel,onAddToPlan,emptyMessage,pageSize,alwaysShown=0}){
 const {list,shown,buttons}=useShowMore(items.length,pageSize,{atLeast:alwaysShown});
 const coverage=state.coverage||[];
 const empty=filtered?emptyMessage:state.loading?'Loading city notices…':coverage.length&&coverage.every(c=>!c.recent)?'Current notices could not be confirmed from the city sources.':coverage.some(c=>c.recent)?'No current notices found in the sources checked.':emptyMessage||'No current notices found. This does not mean all services are unaffected.';
 return <section className="civic-v2-panel" aria-label={channel==='alerts'?'City alerts':'Civic notices'}>
  <div className="civic-v2-toolbar"><span>{items.length} notices</span><button className="nw-btn nw-btn--compact" type="button" onClick={state.refresh}>{state.loading?'Refreshing…':'Refresh notices'}</button></div>
  {coverage.length>0&&<Coverage cities={coverage}/>}
  {state.errors.length>0&&<p className="ua-source-context" role="status">Some updates are unavailable. Showing available notices.</p>}
  {items.length?<><div ref={list} className="civic-v2-grid">{items.slice(0,shown).map((row,i)=><NoticeCard key={row.id||row.link||i} row={row} now={state.now} onAddToPlan={onAddToPlan}/>)}</div>{buttons}</>:<div className="modern-card empty-state"><p>{empty}</p></div>}
 </section>;
}
