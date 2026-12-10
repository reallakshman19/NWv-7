import React from 'react';

import InsightEditorialOverview,{ReportLink,Publication} from './InsightEditorialOverview.jsx';
import {groupReportPerspectives,reportChronology,perspectiveHighlights,compareReportedContributions,storyAngleHistory} from '../../services/insightEditorialBrief.js';
function ReportRow({row, excerpt=false, claims=[]}) {
  return <li className="ib-report">
    <div className="ib-meta">{row.publisher} · <Publication row={row}/>{row.hidden ? ' · Suppressed report (excluded from reading count)' : ''}</div>
    <ReportLink row={row}/>
    {row.threadReference&&<div className="ib-meta">{row.threadReference.relation==='same'?'Direct occurrence reference':'Story-thread reference; same occurrence not established'} · {row.threadReference.reason}</div>}
    {row.suppressionReason && <div className="ib-meta">{row.suppressionReason==='TIER_C_FALLBACK_SUPPRESSED'?'Associated coverage excluded from ranking by source policy; not classified as a duplicate.':'Suppression: '+row.suppressionReason.replaceAll('_',' ').toLowerCase()+' · linked to retained report'}</div>}
    {row.attributedOrigin && <div className="ib-meta">{row.originKind==='relay-label'?'Relay names agency':'Agency attribution'}: {row.attributedOrigin}{row.relay?' · Relay link, not direct agency source':''}</div>}
    {claims.length>0?<div className="ib-meta">{[...new Set(claims.map(claim=>claim.modality+(claim.polarity==='affirmative'?'':' · '+claim.polarity)))].join(' · ')} · Source contribution</div>:excerpt && row.excerpt && <p>{row.excerpt}</p>}
    {row.revisionHistory?.length>0&&<details><summary>Earlier article versions ({row.revisionHistory.length})</summary><p className="ib-meta">Observed publisher text, not independent reports or verified factual changes.</p>{row.revisionHistory.map((revision,index)=><div key={revision.revisionId+'-'+index}><p className="ib-meta">Observed {new Date(revision.observedAt).toLocaleString()} · replaced {new Date(revision.replacedAt).toLocaleString()}</p><strong>{revision.title}</strong><p>{revision.summary}</p></div>)}</details>}
  </li>;
}
const BRIEFING_VIEWS = ['Overview','Timeline','Perspectives','Sources'];
export default function InsightBriefingDetail({event, view, setView, headingRef,historyDays,observedAt,onSelectOccurrence,eventsById}) {
  const cutoff=Number(observedAt)-Number(historyDays)*86400000;
  const within=row=>!Number.isFinite(cutoff)||!row.observedAt||row.observedAt>=cutoff;
  const continuity=event.continuity?{...event.continuity,history:event.continuity.history.filter(within),linked:event.continuity.linked.filter(within).map(row=>({...row,observations:(row.observations||[]).filter(within)})),predecessors:event.continuity.predecessors.filter(within),observations:(event.continuity.observations||[]).filter(within),thread:event.continuity.thread?{...event.continuity.thread,occurrences:event.continuity.thread.occurrences.filter(row=>row.id===event.continuity.id||within(row)).map(row=>({...row,observations:(row.observations||[]).filter(within)}))}:null}:null;
  return <article className="ib-detail" aria-label="Event briefing">
    <h2 ref={headingRef} tabIndex={-1}>{event.headline}</h2>
    {continuity?.thread?.occurrences.length>1&&<section className="ib-editorial-section" aria-label="Continuing story"><h3>{continuity.thread.basis==='qualified scope'?'Continuing story':'Engine-linked coverage'} · {continuity.thread.occurrences.length} occurrence records</h3><p className="ib-meta">Identity basis: {continuity.thread.basis}. Engine-linked coverage is provisional; observation times are not verified event times.</p><details><summary>Explore coverage over time</summary>{continuity.thread.occurrences.map(row=><div className="ib-support" key={row.id}><p>{row.id===continuity.id?'Current occurrence: ':''}{row.headline}</p>{row.source&&<div className="ib-meta"><ReportLink row={row.source}/> · {row.source.publisher} · <Publication row={row.source}/></div>}{row.parentId&&row.id!==continuity.id&&<button type="button" onClick={()=>onSelectOccurrence?.(row.parentId)}>Open occurrence</button>}</div>)}</details></section>}
    {continuity?.threadAmbiguous&&<p className="ib-meta">Several explicit story references are present; continuing-story identity is unresolved.</p>}
    <nav className="ib-views" aria-label="Event information">
      {BRIEFING_VIEWS.map(name => <button key={name} type="button" aria-pressed={view===name} onClick={()=>setView(name)}>{name}</button>)}
    </nav>
    <section aria-label={view}>
      {view==='Overview' && <InsightEditorialOverview event={event} continuity={continuity}/>}
      {view==='Timeline' && <>
        {continuity?.history.length>0&&<section aria-label="Earlier observed story editions"><h3>Earlier observed coverage</h3>{continuity.history.map((row,i)=><p key={i}>{row.observedAt?new Date(row.observedAt).toLocaleString()+' · ':''}{row.headline}</p>)}<p className="ib-meta">Edition observations, not established factual changes.</p></section>}
        {continuity?.predecessors.length>0&&<section aria-label="Ambiguous story lineage"><h3>Earlier related clusters</h3><p className="ib-meta">Membership changed across more than one cluster; no identity was silently inherited.</p>{continuity.predecessors.map(row=><p key={row.id}>{row.headline}</p>)}</section>}
        {continuity?.linked.length>0&&<section aria-label="Related story history"><h3>Linked occurrences</h3>{continuity.linked.map(row=><div key={row.id}><p>{row.headline}{row.observedAt?' · observed '+new Date(row.observedAt).toLocaleString():''}</p>{(row.evidence||[]).map((item,i)=><details key={i}><summary>Source reference: {item.key.replaceAll('|',' / ')}</summary><p><ReportLink row={item.current}/> · {item.current.publisher}</p><p><ReportLink row={item.other}/> · {item.other.publisher}</p><p className="ib-meta">Shared scoped reference; distinct occurrences remain separate.</p></details>)}</div>)}<p className="ib-meta">Explicit story references, not evidence of the same occurrence.</p></section>}
        {continuity?.observations.length>0&&<section aria-label="Prior source observations"><h3>Prior source observations</h3>{continuity.observations.map((row,i)=><div key={i}><ReportLink row={row.source}/> · <Publication row={row.source}/><p className="ib-meta">Observed {new Date(row.observedAt).toLocaleString()} · {row.source.publisher}</p></div>)}</section>}
        <p className="ib-meta">Publication chronology · oldest to newest. These are publication times, not verified occurrence times.</p>
        <ul className="ib-reports">{reportChronology(event.reports).map(row=><ReportRow key={row.id} row={row}/>)}</ul>
      </>}
      {view==='Perspectives' && <>
        {(continuity?.thread?.occurrences.length>1||continuity?.linked.length>0||continuity?.observations.length>0)&&<section aria-label="Angles over time"><h3>Angles over time</h3><p className="ib-meta">Compare reported contributions across linked occurrence records. Related coverage is not proof of a new event or independent confirmation.</p>{storyAngleHistory(event,continuity,eventsById).map(group=><details key={group.kind}><summary>{group.kind} · {group.items.length} contributions</summary>{group.items.map((item,i)=><div className="ib-support" key={i}><p>{item.text}</p><div className="ib-meta"><ReportLink row={item.row}>{item.row.publisher||'Source'}</ReportLink> · <Publication row={item.row}/>{item.historical?' · Archived headline':''}{item.relatedOnly?' · Related coverage; identity unresolved':''}{item.claim?' · '+item.claim.modality:''}</div>{item.parentId&&item.parentId!==event.id&&<button type="button" onClick={()=>onSelectOccurrence?.(item.parentId)}>Open occurrence</button>}</div>)}</details>)}</section>}
        <p className="ib-meta">Source-assertion contributions and reporting formats are separate. Unknown contributions remain readable.</p>
        {compareReportedContributions(event).map((group,i)=><section className="ib-perspective" key={'difference-'+i}><h3>Reported differences — {group.label}</h3><p className="ib-meta">Different {group.axes.join(', ')}; source scope may differ, not an established contradiction.</p>{group.variants.map(({row,claim},j)=><div className="ib-support" key={row.id+'-'+j}><p>{claim.scope}</p>{claim.span!==claim.scope&&<details><summary>Source wording in context</summary><p>{claim.span}</p></details>}<div className="ib-meta"><ReportLink row={row}>{row.publisher}</ReportLink> · <Publication row={row}/> · {claim.modality}</div></div>)}</section>)}
        {groupReportPerspectives(event.reports).map(group=><section className="ib-perspective" key={group.kind}><h3>{group.kind} <span className="ib-meta">· {group.rows.length} reports</span></h3>{perspectiveHighlights(group).map((item,i)=><div className="ib-support" key={i}><p>{item.text}</p>{item.sourceSpan!==item.text&&<details><summary>Source wording in context</summary><p>{item.sourceSpan}</p></details>}<div className="ib-meta"><ReportLink row={item.row}>{item.row.publisher}</ReportLink> · <Publication row={item.row}/> · {item.claim.modality}{item.claim.basis==='role-action'?' · Candidate contribution':''}{item.reportIds.length>1?' · '+item.reportIds.length+' matching extracted records':''}</div></div>)}<details open={!perspectiveHighlights(group).length}><summary>Original reports ({group.rows.length})</summary><ul className="ib-reports">{group.rows.map(row=><ReportRow key={row.id} row={row} claims={group.evidenceById[row.id]} excerpt/>)}</ul></details></section>)}
      </>}
      {view==='Sources' && <>
        <p>{event.reports.length} available source records · {event.hiddenCount-(event.policyExcludedCount||0)} repeats · {event.policyExcludedCount||0} policy-excluded reports · {event.missingCount} referenced records unavailable</p>
        <ul className="ib-reports">{event.reports.map(row=><ReportRow key={row.id} row={row}/>)}</ul>
        <details><summary>Ranking information</summary><p>Existing engine rank {event.rank+1}. {Number.isFinite(event.score) ? 'Ranking score '+event.score.toFixed(3)+'. ' : ''}Ranking does not establish factual accuracy.</p></details>
      </>}
    </section>
  </article>;
}
