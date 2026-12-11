import InsightQualification from './InsightQualification.jsx';
import {claimQualification} from '../../services/insightQualification.js';
import React,{useMemo} from 'react';
import {safeReportUrl} from '../../services/insightEventBriefing.js';
import {createEditorialViewProjection,cleanSourceText} from '../../services/insightEditorialBrief.js';
export function ReportLink({row,children}){
 const url=safeReportUrl(row?.url);
 return url?<a href={url} target="_blank" rel="noopener noreferrer">{children||row.title||row.publisher}</a>:<span>{children||row?.title||'Source link unavailable'}</span>;
}
export function Publication({row}){
 return row?.publishedAt?<time dateTime={new Date(row.publishedAt).toISOString()}>{new Date(row.publishedAt).toLocaleString()}</time>:<InsightQualification kind="clock">Publication time unknown</InsightQualification>;
}
function Attribution({row}){
 return <span className="ib-meta"><ReportLink row={row}>{row.publisher}</ReportLink> · <Publication row={row}/>{row.attributedOrigin?' · '+row.attributedOrigin:''}{row.relay&&<InsightQualification kind="related">Relay link</InsightQualification>}</span>;
}
export function ReportedChanges({event}){
 const changes=event.reportedChanges||[];
 if(!changes.length)return null;
 return <section aria-label="Explicitly reported changes"><h4>Explicitly reported changes</h4>{changes.map((change,i)=><div className="ib-support" key={change.source.id+'-'+i}><strong>{change.kind}</strong><p>{change.excerpt}</p><Attribution row={change.source}/>{change.span!==change.excerpt&&<details><summary>Source wording in context</summary><p>{change.span}</p></details>}</div>)}<InsightQualification>Publisher-reported actions, not independently verified state transitions. No earlier state has been invented.</InsightQualification></section>;
}
export default function InsightEditorialOverview({event,continuity=event.continuity,projection,revisionCount,storyChanges=[]}){
 const view=useMemo(()=>projection||createEditorialViewProjection(event),[event,projection]);
 const {thread,synthesis}=view;
 const {primary,context:supporting,angles,relatedCount,matching=[]}=synthesis,lead=primary.source;
 return <>
  <section className="ib-editorial-section" aria-label="Executive summary">
   <div className="ib-eyebrow">Executive summary</div><h3>{event.contextOnly?'Analysis and context':'The reported event'}</h3>
   {lead?<><p className="ib-assertion">{event.leadMatchesHeadline?'Reported assertion: ':'Related report: '}<ReportLink row={lead}/></p>
    {primary.sentences.length>0?<div className="ib-source-excerpt"><span className="ib-eyebrow">From the report</span>{primary.sentences.map((sentence,i)=><p key={i}>{sentence}</p>)}</div>:<InsightQualification>No equivalent typed assertion was established in the supplied excerpt.</InsightQualification>}
    {primary.context.length>0&&<div className="ib-source-excerpt"><span className="ib-eyebrow">Related context <InsightQualification kind="related">Related source context, not confirmation</InsightQualification></span>{primary.context.map((sentence,i)=><p key={i}>{sentence}</p>)}</div>}
    <Attribution row={lead}/>
    {matching.length>0&&<details className="ib-context"><summary>Other reports of the same assertion ({matching.length})</summary>{matching.map(row=><div key={row.id}><ReportLink row={row}/><p><Attribution row={row}/></p></div>)}<InsightQualification>Matching attributed assertions; independence and factual confirmation have not been established.</InsightQualification></details>}
    {!event.leadMatchesHeadline&&<InsightQualification kind="unknown">Exact headline source unavailable; the linked report is shown in its own wording.</InsightQualification>}
    {lead.excerpt&&lead.excerpt!==lead.title&&<details className="ib-context"><summary>Full supplied excerpt</summary><p>{cleanSourceText(lead.excerpt)}</p></details>}
   </>:<InsightQualification kind="unknown">Source evidence unavailable in this edition.</InsightQualification>}
   {angles.length>0?<div aria-label="Additional editorial findings"><h4>What else the reporting contributes</h4>
   {angles.map(({kind,contribution:item,count,key})=><div className="ib-support" key={key}><strong>{kind}</strong><p>{item.text}</p><Attribution row={item.row}/><p className="ib-meta"><InsightQualification>{[claimQualification(item.claim),count>1?count+' extracted contributions':null].filter(Boolean).join(' · ')}</InsightQualification></p>{item.sourceSpan!==item.text&&<details><summary>Source wording in context</summary><p>{item.sourceSpan}</p></details>}{item.observations?.length>1&&<details><summary>Matching reported wording ({item.observations.length} source records)</summary>{item.observations.map(({row,claim})=><div key={row.id}><p>{claim.scope}</p><Attribution row={row}/></div>)}<InsightQualification>Matching wording does not establish independent corroboration.</InsightQualification></details>}</div>)}
   <InsightQualification>Additional source-attributed contributions, not independently verified facts. Open Perspectives for all available contributions.</InsightQualification></div>:<InsightQualification>No additional typed contribution selected for this summary. Original reports remain available in Perspectives and Sources.</InsightQualification>}
  </section>
  <section className="ib-editorial-section" aria-label="Developments">
   <div className="ib-eyebrow">Developments</div><h3>What has changed</h3>
   {event.correction?<><p>Source-marked correction or withdrawal.</p><ReportLink row={event.correction}/><p>{event.correction.excerpt}</p><Attribution row={event.correction}/></>:event.development?<><div className="ib-transition"><div><span className="ib-eyebrow">Earlier report</span><p>{event.development.before.excerpt}</p><Attribution row={event.development.before.source}/></div><div><span className="ib-eyebrow">Later report</span><p>{event.development.after.excerpt}</p><Attribution row={event.development.after.source}/></div></div><InsightQualification>{event.development.limitation}</InsightQualification></>:event.reportedChanges?.length>0?<InsightQualification>Sources explicitly report a change; see the attributed wording below.</InsightQualification>:<InsightQualification>No distinct factual development established from the supplied reports.</InsightQualification>}
   <ReportedChanges event={event}/>
   {event.latest&&event.latest.id!==lead?.id&&<div className="ib-latest"><span className="ib-eyebrow">Most recent publication</span><p><ReportLink row={event.latest}/></p><Attribution row={event.latest}/><InsightQualification>A later publication is not necessarily a new development.</InsightQualification></div>}
   {revisionCount>0&&<InsightQualification>{revisionCount+' earlier article versions are available in Sources. Text revisions are not automatically factual developments.'}</InsightQualification>}
  </section>
  {storyChanges.length>0&&<section className="ib-editorial-section" aria-label="Story changes"><h3>How reported positions changed</h3>{storyChanges.map((change,i)=><details key={i}><summary>Reported {change.axes.join(', ')} variation</summary><p>Earlier report: {change.before.text}</p><Attribution row={change.before.row}/><p>Later report: {change.after.text}</p><Attribution row={change.after.row}/><InsightQualification>Publication order is not verified event chronology; this is an attributed difference, not a verified factual transition.</InsightQualification></details>)}</section>}
  {view.differences.length>0&&<section className="ib-editorial-section" aria-label="Reporting differences"><h3>Where reporting differs</h3>{view.differences.map((group,i)=><details key={i} open={group.possibleConflict}><summary>{group.possibleConflict?'Possibly opposed reporting':'Comparable reported variation'} — {group.label}</summary>{group.variants.map(({row,claim},j)=><div key={row.id+'-'+j} className="ib-support"><p>{claim.scope}</p><Attribution row={row}/></div>)}<InsightQualification>{'Reported differences in '+group.axes.join(', ')+'. Source scope and timing may differ; this is not a verified contradiction.'}</InsightQualification></details>)}</section>}
  {supporting.length>0&&<section className="ib-editorial-section" aria-label="Additional reporting"><div className="ib-eyebrow">Additional reporting</div><h3>Additional context not already in the summary</h3>
   {supporting.map(item=><div className="ib-support" key={item.source.id}>{item.showHeadline&&<ReportLink row={item.source}/>} {item.sentences.map((sentence,i)=><p key={i}>{sentence}</p>)}{item.context.length>0&&<div><span className="ib-meta">Related source context</span>{item.context.map((sentence,i)=><p key={i}>{sentence}</p>)}</div>}{item.unmatchedContext?.length>0&&<div><InsightQualification kind="related">Additional supplied excerpt — contextual relationship not established</InsightQualification>{item.unmatchedContext.map((sentence,i)=><p key={i}>{sentence}</p>)}</div>}<Attribution row={item.source}/></div>)}
   <InsightQualification>The engine associates these reports with the same occurrence; this is not independent confirmation.</InsightQualification>
  </section>}
  {thread.length>0&&<section className="ib-editorial-section" aria-label="Developing story coverage"><h3>Related developments</h3><InsightQualification>Explicit story references; these reports are not necessarily the same occurrence or a new factual change.</InsightQualification>{thread.map(item=><div className="ib-support" key={item.source.id}><ReportLink row={item.source}/>{item.sentences.map((sentence,i)=><p key={i}>{sentence}</p>)}{item.context?.length>0&&<div><span className="ib-meta">Related source context</span>{item.context.map((sentence,i)=><p key={i}>{sentence}</p>)}</div>}<Attribution row={item.source}/>
   {item.contributions?.map(({kind,contribution,key})=><div className="ib-support" key={key}><strong>{kind}</strong><p>{contribution.text}</p><Attribution row={contribution.row}/>{contribution.sourceSpan!==contribution.text&&<details><summary>Source wording in context</summary><p>{contribution.sourceSpan}</p></details>}</div>)}
   {item.reports?.length>1&&<details><summary>Reports within this linked occurrence ({item.reports.length})</summary>{item.reports.map(row=><div key={row.id}><ReportLink row={row}/><Attribution row={row}/></div>)}</details>}
   </div>)}</section>}
  {continuity?.linked.length>0&&<section className="ib-editorial-section" aria-label="Earlier and related coverage"><h3>Story coverage over time</h3>{continuity.linked.map(row=><div className="ib-support" key={row.id}><p>{row.headline}</p>{row.evidence?.map((item,i)=><p className="ib-meta" key={i}><ReportLink row={item.other}>{item.other.publisher||'Earlier source'}</ReportLink> · <Publication row={item.other}/></p>)}</div>)}<InsightQualification>Related source references, not independently established new facts.</InsightQualification></section>}
  <section className="ib-editorial-section" aria-label="Evidence and limitations">
   <div className="ib-eyebrow">Evidence and limitations</div><h3>Reporting coverage</h3>
   <dl className="ib-evidence-grid"><div><dt>Reports</dt><dd>{event.visibleCount}</dd></div><div><dt>Publisher families</dt><dd>{event.publisherCount}</dd></div><div><dt>Attributed agencies</dt><dd>{event.originCount}</dd></div><div><dt>Relay records</dt><dd>{event.relayCount}</dd></div></dl>
   <InsightQualification>{event.unknownOriginCount+' reports without attributed agency. Publisher and agency counts do not establish independent corroboration.'}</InsightQualification>
   {relatedCount>0&&<InsightQualification kind="related">{relatedCount+' additional reports have related or unresolved occurrence identity.'}</InsightQualification>}
   {event.weak&&<InsightQualification kind="warning">Limited coverage: the evidence may change as more reports become available.</InsightQualification>}
  </section>
 </>;
}
