import React,{useMemo} from 'react';
import {buildStoryBriefing} from '../../services/insightStoryBriefing.js';
import {conciseInsightBrief} from '../../services/insightReaderPresentation.js';
import {ReportLink,Publication} from './InsightEditorialOverview.jsx';
import InsightAngleLabel from './InsightAngleLabel.jsx';
import InsightQualification from './InsightQualification.jsx';

function EvidenceLine({item,onSelectOccurrence}){
 return <div className="ib-support" data-story-role={item.role}>
  {item.role==='report'||item.role==='context'?<InsightAngleLabel evidence={item.evidence}/>:null}
  {item.detail&&<span className="ib-meta">{item.detail.label}</span>}
  {item.context&&<span className="ib-meta">{item.context.label}</span>}
  {item.role==='reported-sequence'&&<span className="ib-meta">Reported sequence <InsightQualification kind="clock">The source describes an order of actions; this is not an independently established state transition.</InsightQualification></span>}
  {item.role==='reported-stage-progression'&&<span className="ib-meta">{item.stage} <InsightQualification kind="clock">Earlier source reported a prospect; later source reported a decision. Taking office or independent confirmation is not established.</InsightQualification></span>}
  {item.role==='reported-comparison'&&<InsightQualification kind="clock">Comparable source-reported variation; not an independently established change or contradiction.</InsightQualification>}
  {item.before&&<><p>{item.before.text}</p><span className="ib-meta"><ReportLink row={item.before.row}>{item.before.row.publisher||'Source'}</ReportLink> · <Publication row={item.before.row}/></span></>}
  {item.historyRelation&&<span className="ib-meta">{item.historyRelation==='qualified-thread'?'Continuing story coverage':'Related coverage'}</span>}
  <p>{item.text}</p>
  <span className="ib-meta"><ReportLink row={item.row}>{item.row.publisher||'Source'}</ReportLink> · <Publication row={item.row}/>
   {item.relation==='related-coverage'&&<InsightQualification kind="related">Related reporting; not established as the same occurrence or a material development.</InsightQualification>}
   {item.qualified&&<InsightQualification>Conditional or attributed source wording; no completed outcome inferred.</InsightQualification>}
  </span>
  {item.parentId&&onSelectOccurrence&&<button type="button" onClick={()=>onSelectOccurrence(item.parentId)}>Read related story</button>}
 </div>;
}
export default function InsightStoryBriefing({event,projection,continuity,eventsById,limit,onSelectOccurrence,historyChanges}){
 const digest=useMemo(()=>{
  const brief=conciseInsightBrief(event,projection,limit);
  const findings=[...brief.lead,...brief.highlights];
  return buildStoryBriefing(event,{limit,continuity,eventsById,historyChanges,shown:findings.map(item=>item.text),shownSources:findings.map(item=>({row:item.source,text:item.text}))});
 },[event,projection,continuity,eventsById,limit,historyChanges]);
 if(!digest.significance.length&&!digest.developments.length&&!digest.progressions.length&&!digest.sequences.length&&!digest.angles.length&&!digest.history.length)return null;
 const section=(title,items)=>items.length>0&&<section aria-label={title}><h3>{title}</h3>{items.map(item=><EvidenceLine key={item.row.id+'|'+item.text} item={item} onSelectOccurrence={onSelectOccurrence}/>)}</section>;
 return <div className="ib-story-digest" aria-label="Story intelligence">
  {section('What changed in reporting',[...digest.developments,...digest.progressions,...digest.sequences])}
  {section('Why it matters — reported context',digest.significance)}
  {section('Additional reporting',digest.angles)}
  {section('Story coverage over time',digest.history)}
  {digest.unresolved&&<InsightQualification kind="clock">Related reports do not establish a material change.</InsightQualification>}
 </div>;
}
