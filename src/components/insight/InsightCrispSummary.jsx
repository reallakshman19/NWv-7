import InsightQualification from './InsightQualification.jsx';
import InsightAngleLabel from './InsightAngleLabel.jsx';
import {claimQualification} from '../../services/insightQualification.js';
import React,{useMemo} from 'react';
import {reportedContextRole,reportedSequence} from '../../services/insightStoryContext.js';
import {conciseInsightBrief} from '../../services/insightReaderPresentation.js';
import {ReportLink,Publication} from './InsightEditorialOverview.jsx';
function Finding({item}){
 const sequence=reportedSequence(item.source,item.text),context=reportedContextRole(item.source,item.text);
 return <div className="ib-finding" data-story-role={sequence?'reported-sequence':context?'reported-context':undefined}>{(sequence||context)&&<span className="ib-meta">{sequence?'Reported sequence':context.label}</span>}<InsightAngleLabel evidence={item.angleEvidence}/><p>{item.contextOnly&&<InsightQualification kind="related">{item.kind}</InsightQualification>}{item.text}</p>
 <span className="ib-meta"><ReportLink row={item.source}>{item.source.publisher}</ReportLink>{item.source.attributedOrigin?' · '+item.source.attributedOrigin:''}{item.source.relay&&<InsightQualification kind="related">Relayed report</InsightQualification>} · <Publication row={item.source}/><InsightQualification>{claimQualification({...item,basis:item.candidate?'role-action':undefined})}</InsightQualification></span></div>;
}
export default function InsightCrispSummary({event,projection,limit}){
 const brief=useMemo(()=>conciseInsightBrief(event,projection,limit),[event,projection,limit]),source=projection.synthesis.primary.source;
 return <div className="ib-crisp">
 {source&&<div className="ib-meta"><ReportLink row={source}>{source.publisher}</ReportLink>{source.attributedOrigin?' · '+source.attributedOrigin:''}{source.relay&&<InsightQualification kind="related">Relayed report</InsightQualification>} · <Publication row={source}/> · {event.visibleCount} {event.visibleCount===1?'report':'reports'}{event.weak&&<InsightQualification kind="warning">Limited coverage</InsightQualification>}</div>}
 {(brief.lead.length>0||brief.highlights.length>0)&&<h3>Key findings</h3>}
 {brief.lead.map((item,i)=><Finding key={i} item={item}/>)}
 {!brief.lead.length&&!brief.highlights.length&&<InsightQualification kind="unknown">{source?'No additional summary supplied.':'Source evidence unavailable.'}</InsightQualification>}
 {event.correction&&<p className="ib-warning">A source has marked a correction or withdrawal: <ReportLink row={event.correction}/>.</p>}
 {!event.correction&&event.reportedChanges?.length>0&&<InsightQualification kind="clock">Reported changes available in Timeline.</InsightQualification>}
 {brief.highlights.length>0&&<section><h3>Additional reporting</h3>{brief.highlights.map((item,i)=><Finding key={i} item={item}/>)}</section>}
 {projection.differences.some(group=>group.possibleConflict)&&<InsightQualification kind="warning">Some reports may disagree. See Angles.</InsightQualification>}
 </div>;
}
