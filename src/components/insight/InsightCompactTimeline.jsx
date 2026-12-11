import React,{useMemo} from 'react';
import {compactStoryTimeline} from '../../services/insightOverviewIntelligence.js';
import {Publication,ReportLink} from './InsightEditorialOverview.jsx';
export default function InsightCompactTimeline({event,limit}){
 const entries=useMemo(()=>compactStoryTimeline(event,limit),[event,limit]);
 return <section className="ib-compact-timeline" aria-label="Story timeline">
  <h3>Story timeline</h3>
  <p className="ib-meta">Publication times, not verified event times.</p>
  {entries.length?<ol>{entries.map(({row,text,kind},i)=><li key={row.id+'-'+i}>
   <div className="ib-time"><Publication row={row}/><span className="ib-meta"> · {kind}</span></div>
   <p>{text}</p><span className="ib-meta"><ReportLink row={row}>{row.publisher}</ReportLink></span>
  </li>)}</ol>:<p className="ib-meta">No dated source reports available.</p>}
 </section>;
}
