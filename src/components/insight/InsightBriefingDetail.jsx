import React from 'react';

function ReportLink({row}) {
  return row?.url ? <a href={row.url} target="_blank" rel="noopener noreferrer">{row.title || row.publisher}</a> : <span>{row?.title || 'Source link unavailable'}</span>;
}
function Publication({row}) {
  return row?.publishedAt ? <time dateTime={new Date(row.publishedAt).toISOString()}>{new Date(row.publishedAt).toLocaleString()}</time> : <span>Publication time unknown</span>;
}
function ReportRow({row, excerpt=false}) {
  return <li className="ib-report">
    <div className="ib-meta">{row.publisher} · <Publication row={row}/>{row.hidden ? ' · Suppressed report (excluded from reading count)' : ''}</div>
    <ReportLink row={row}/>
    {row.threadReference&&<div className="ib-meta">{row.threadReference.relation==='same'?'Direct occurrence reference':'Story-thread reference; same occurrence not established'} · {row.threadReference.reason}</div>}
    {row.suppressionReason && <div className="ib-meta">Suppression: {row.suppressionReason.replaceAll('_',' ').toLowerCase()} · linked to retained report</div>}
    {row.attributedOrigin && <div className="ib-meta">{row.originKind==='relay-label'?'Relay names agency':'Agency attribution'}: {row.attributedOrigin}{row.relay?' · Relay link, not direct agency source':''}</div>}
    {excerpt && row.excerpt && <p>{row.excerpt}</p>}
    {row.revisionHistory?.length>0&&<details><summary>Earlier article versions ({row.revisionHistory.length})</summary><p className="ib-meta">Observed publisher text, not independent reports or verified factual changes.</p>{row.revisionHistory.map((revision,index)=><div key={revision.revisionId+'-'+index}><p className="ib-meta">Observed {new Date(revision.observedAt).toLocaleString()} · replaced {new Date(revision.replacedAt).toLocaleString()}</p><strong>{revision.title}</strong><p>{revision.summary}</p></div>)}</details>}
  </li>;
}
const BRIEFING_VIEWS = ['Overview','Timeline','Perspectives','Sources'];
export default function InsightBriefingDetail({event, view, setView, headingRef}) {
  return <article className="ib-detail" aria-label="Event briefing">
    <h2 ref={headingRef} tabIndex={-1}>{event.headline}</h2>
    <nav className="ib-views" aria-label="Event information">
      {BRIEFING_VIEWS.map(name => <button key={name} type="button" aria-pressed={view===name} onClick={()=>setView(name)}>{name}</button>)}
    </nav>
    <section aria-label={view}>
      {view==='Overview' && <>
        <h3>{event.contextOnly?'Analysis and context':'What happened'}</h3>
        {event.lead ? <>
          <p className="ib-assertion">{event.leadMatchesHeadline?'Reported assertion: ':'Related report (exact headline source unavailable): '}<ReportLink row={event.lead}/></p>
          <div className="ib-meta">Reported by {event.lead.publisher} · <Publication row={event.lead}/>{event.lead.relay?' · Relay':''}</div>
          {event.lead.excerpt&&event.lead.excerpt!==event.lead.title&&<details className="ib-context"><summary>Publisher excerpt and context</summary><p>{event.lead.excerpt}</p><p className="ib-meta">May include historical background; not independent verification of this occurrence.</p></details>}
        </> : <p>Source evidence unavailable in this edition.</p>}
        <h3>What changed</h3>
        {event.correction ? <><p>Source-marked correction; not independently verified.</p><ReportLink row={event.correction}/><p>{event.correction.excerpt}</p></> : event.development ? <><p>{event.development.after.excerpt}</p><p className="ib-meta">{event.development.limitation}</p><div>Later report: <ReportLink row={event.development.after.source}/></div><div>Earlier report: <ReportLink row={event.development.before.source}/></div></> : <p>No distinct factual update established from the available evidence.</p>}
        {event.latest && event.latest.id!==event.lead?.id && <><h3>Latest report</h3><Publication row={event.latest}/><div><ReportLink row={event.latest}/></div></>}
        {event.revisionCount>0&&<p className="ib-meta">{event.revisionCount} earlier article versions available in Sources and Timeline. A text revision is not automatically a factual development.</p>}
        {event.referenceCount>0&&<p className="ib-meta">{event.referenceCount} reports linked through developing-story references, not asserted to describe the identical occurrence.</p>}
        <h3>Reporting coverage</h3>
        <p>{event.visibleCount} reports · {event.publisherCount} publisher families · {event.originCount} attributed agency origins</p>
        <p className="ib-meta">{event.unknownOriginCount} reports without attributed agency · {event.relayCount} relay records. An agency name or publisher label does not establish independent corroboration.</p>
        {event.weak && <p>Limited coverage; further reporting may clarify this event.</p>}
      </>}
      {view==='Timeline' && <>
        <p className="ib-meta">Report publication chronology, not verified event occurrence dates.</p>
        <ul className="ib-reports">{event.reports.filter(row=>!row.hidden).map(row=><ReportRow key={row.id} row={row}/>)}</ul>
      </>}
      {view==='Perspectives' && <>
        <p className="ib-meta">Publisher-attributed excerpts, not inferred opinions or independently established facts.</p>
        <ul className="ib-reports">{event.reports.filter(row=>!row.hidden).map(row=><ReportRow key={row.id} row={row} excerpt/>)}</ul>
      </>}
      {view==='Sources' && <>
        <p>{event.reports.length} available source records · {event.hiddenCount} repeats · {event.missingCount} referenced records unavailable</p>
        <ul className="ib-reports">{event.reports.map(row=><ReportRow key={row.id} row={row}/>)}</ul>
        <details><summary>Ranking information</summary><p>Existing engine rank {event.rank+1}. {Number.isFinite(event.score) ? 'Ranking score '+event.score.toFixed(3)+'. ' : ''}Ranking does not establish factual accuracy.</p></details>
      </>}
    </section>
  </article>;
}
