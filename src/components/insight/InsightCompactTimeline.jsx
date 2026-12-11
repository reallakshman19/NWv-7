import InsightQualification from './InsightQualification.jsx';
import React,{useMemo} from 'react';
import InsightAngleLabel from './InsightAngleLabel.jsx';
import {compactStoryTimeline,readerAngleEvidence} from '../../services/insightOverviewIntelligence.js';
import {Publication,ReportLink} from './InsightEditorialOverview.jsx';
export default function InsightCompactTimeline({event,limit}){
 const entries=useMemo(()=>compactStoryTimeline(event,limit),[event,limit]);
 return <section className="ib-compact-timeline" aria-label="Story timeline">
  <h3>Story timeline <InsightQualification kind="clock">Publication times, not verified event times.</InsightQualification></h3>
  {entries.length?<ol>{entries.map(({row,text,kind},i)=><li key={row.id+'-'+i}>
   <div className="ib-time"><Publication row={row}/><InsightQualification kind="clock">{kind}</InsightQualification></div>
   <InsightAngleLabel evidence={readerAngleEvidence(row,text)}/>
   <p>{text}</p><span className="ib-meta"><ReportLink row={row}>{row.publisher}</ReportLink></span>
  </li>)}</ol>:<InsightQualification kind="unknown">No dated source reports available.</InsightQualification>}
 </section>;
}
