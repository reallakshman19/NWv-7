import React,{useMemo} from 'react';
import {conciseInsightBrief} from '../../services/insightReaderPresentation.js';
import {ReportLink,Publication} from './InsightEditorialOverview.jsx';
function Finding({item}){
 return <div className="ib-finding"><span className="ib-angle-label">{item.angle}</span><p>{item.contextOnly&&<strong>{item.kind}: </strong>}{item.text}</p>
 <span className="ib-meta"><ReportLink row={item.source}>{item.source.publisher}</ReportLink>{item.source.attributedOrigin?' · '+item.source.attributedOrigin:''}{item.source.relay?' (relay)':''} · <Publication row={item.source}/>{item.modality?' · '+item.modality:''}{item.polarity&&item.polarity!=='affirmative'?' · '+item.polarity:''}{item.candidate?' · Possible reporting angle':''}</span></div>;
}
export default function InsightCrispSummary({event,projection,limit}){
 const brief=useMemo(()=>conciseInsightBrief(event,projection,limit),[event,projection,limit]),source=projection.synthesis.primary.source;
 return <div className="ib-crisp">
 {source&&<div className="ib-meta"><ReportLink row={source}>{source.publisher}</ReportLink>{source.attributedOrigin?' · '+source.attributedOrigin:''}{source.relay?' (relay)':''} · <Publication row={source}/> · {event.visibleCount} {event.visibleCount===1?'report':'reports'}{event.weak?' · Limited coverage':''}</div>}
 {(brief.lead.length>0||brief.highlights.length>0)&&<h3>Key findings</h3>}
 {brief.lead.map((item,i)=><Finding key={i} item={item}/>)}
 {!brief.lead.length&&!brief.highlights.length&&<p className="ib-meta">{source?'No additional summary supplied. See original reporting below.':'Source evidence unavailable.'}</p>}
 {event.correction&&<p className="ib-warning">A source has marked a correction or withdrawal: <ReportLink row={event.correction}/>.</p>}
 {!event.correction&&event.reportedChanges?.length>0&&<p className="ib-meta">Reported changes available in Timeline.</p>}
 {brief.highlights.length>0&&<section><h3>Additional reporting</h3>{brief.highlights.map((item,i)=><Finding key={i} item={item}/>)}</section>}
 {projection.differences.some(group=>group.possibleConflict)&&<p className="ib-warning">Some reports may disagree. See Perspectives.</p>}
 </div>;
}
