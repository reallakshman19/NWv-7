import React,{useEffect,useRef} from 'react';
import '../../styles/InsightDayTimeline.css';
function safeReportUrl(value){try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}}
export default function InsightDayTimeline({days,focusAngle,timelineLimit,summaryLimit}){
 const root=useRef(null);
 useEffect(()=>{if(!focusAngle)return;const target=[...(root.current?.querySelectorAll('.ib-day-disclosure')||[])].find(el=>[...el.querySelectorAll('.ib-day-angle')].some(a=>a.getAttribute('aria-label')===focusAngle));if(target){target.open=true;target.querySelector('summary')?.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}},[focusAngle,days]);
 return <section ref={root} className="ib-compact-timeline" aria-label="Story timeline">
  <h3>Story timeline <span className="ib-meta" title="Publication dates in UTC, not verified event dates">ⓘ</span></h3>
  {days.length?<ol>{days.map((day,index)=><li key={day.day}>
   <details className="ib-day-disclosure">
    <summary className="ib-day-summary">
     <span><time dateTime={day.day}>{day.day}</time><span className="ib-meta"> · {day.angleCount} angles · {day.claimCount} contributions</span><span className="ib-day-headline">{day.summary}</span>{index<timelineLimit&&summaryLimit>2&&day.angles.flatMap(a=>a.contributions).filter(c=>c.text!==day.summary).slice(0,summaryLimit-1).map(c=><span key={c.key} className="ib-meta ib-day-headline">{c.text}</span>)}</span>
     <span aria-hidden="true" className="ib-day-icon"><span className="ib-day-plus">+</span><span className="ib-day-minus">−</span></span>
    </summary>
    {day.angles.map(group=><section key={group.label} className="ib-day-angle" aria-label={group.label}>
     <strong className="ib-category">{group.label}</strong>
     {group.contributions.map(claim=><div className="ib-day-claim" key={claim.key}>
      <p>{claim.text}</p>
      {(claim.modality||claim.polarity)&&<span className="ib-meta">{[claim.modality,claim.polarity==='negative or qualified'?claim.polarity:null].filter(Boolean).join(' · ')}</span>}
      <details><summary>{claim.sources.length} source{claim.sources.length===1?'':'s'}</summary>
       <ul>{claim.sources.map(row=>{const url=safeReportUrl(row.url);return <li key={row.url+'-'+row.publishedAt}>{url?<a href={url} target="_blank" rel="noopener noreferrer">{row.publisher||row.title}</a>:<span>{row.publisher||row.title}</span>} · <time dateTime={new Date(row.publishedAt).toISOString()}>{new Date(row.publishedAt).toLocaleString()}</time>{row.reportingOrigin&&<span className="ib-meta"> · Origin: {row.reportingOrigin}</span>}{claim.sourceStatements?.filter(s=>s.url===row.url&&s.publishedAt===row.publishedAt&&s.text!==claim.text).map(s=><p key={s.text} className="ib-meta">{s.text}</p>)}</li>;})}</ul>
      </details>
     </div>)}
    </section>)}
   </details>
  </li>)}</ol>:<span className="ib-meta">No dated distinct contributions in this edition.</span>}
 </section>;
}
