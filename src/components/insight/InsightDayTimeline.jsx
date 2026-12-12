import React from 'react';
import '../../styles/InsightDayTimeline.css';
import {safeReportUrl} from '../../services/insightEventBriefing.js';
export default function InsightDayTimeline({days}){
 return <section className="ib-compact-timeline" aria-label="Story timeline">
  <h3>Story timeline <span className="ib-meta" title="Publication dates in UTC, not verified event dates">ⓘ</span></h3>
  {days.length?<ol>{days.map(day=><li key={day.day}>
   <details className="ib-day-disclosure">
    <summary className="ib-day-summary">
     <span><time dateTime={day.day}>{day.day}</time><span className="ib-meta"> · {day.angleCount} angles · {day.claimCount} contributions</span><span className="ib-day-headline">{day.summary}</span></span>
     <span aria-hidden="true" className="ib-day-icon"><span className="ib-day-plus">+</span><span className="ib-day-minus">−</span></span>
    </summary>
    {day.angles.map(group=><section key={group.label} className="ib-day-angle" aria-label={group.label}>
     <strong className="ib-category">{group.label}</strong>
     {group.contributions.map(claim=><div className="ib-day-claim" key={claim.key}>
      <p>{claim.text}</p>
      {claim.modality&&<span className="ib-meta">{claim.modality}</span>}
      <details><summary>{claim.sources.length} source{claim.sources.length===1?'':'s'}</summary>
       <ul>{claim.sources.map(row=>{const url=safeReportUrl(row.url);return <li key={row.url+'-'+row.publishedAt}>{url?<a href={url} target="_blank" rel="noopener noreferrer">{row.publisher||row.title}</a>:<span>{row.publisher||row.title}</span>} · <time dateTime={new Date(row.publishedAt).toISOString()}>{new Date(row.publishedAt).toLocaleString()}</time></li>;})}</ul>
      </details>
     </div>)}
    </section>)}
   </details>
  </li>)}</ol>:<span className="ib-meta">No dated distinct contributions in this edition.</span>}
 </section>;
}
