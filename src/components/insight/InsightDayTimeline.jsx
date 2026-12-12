import React,{useEffect,useRef,useState} from 'react';
import '../../styles/InsightDayTimeline.css';
function safeReportUrl(value){try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}}
function InsightDayTimeline({days,focusAngle,timelineLimit,summaryLimit}){
 const root=useRef(null),[showAll,setShowAll]=useState(false),[openDays,setOpenDays]=useState(()=>new Set());
 const focusedIndex=focusAngle?days.findIndex(day=>day.angles.some(a=>a.label===focusAngle)):-1;
 const limit=Number.isInteger(timelineLimit)&&timelineLimit>0?timelineLimit:days.length;
 const shown=showAll||focusedIndex>=limit?days:days.slice(0,limit);
 useEffect(()=>{if(!focusAngle)return;const targetDay=days.find(day=>day.angles.some(a=>a.label===focusAngle));const target=[...(root.current?.querySelectorAll('.ib-day-disclosure')||[])].find(el=>el.dataset.day===targetDay?.day);if(target){target.open=true;target.querySelector('summary')?.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}},[focusAngle,days,showAll]);
 return <section ref={root} className="ib-compact-timeline" aria-label="Story timeline">
  <h3>Story timeline <span className="ib-meta" title="Publication dates in UTC, not verified event dates">ⓘ</span></h3>
  {shown.length?<ol>{shown.map(day=><li key={day.day}>
   <details className="ib-day-disclosure" data-day={day.day} open={openDays.has(day.day)} onToggle={event=>{const opened=event.currentTarget.open;setOpenDays(old=>{if(old.has(day.day)===opened)return old;const next=new Set(old);if(opened)next.add(day.day);else next.delete(day.day);return next;});}}>
    <summary className="ib-day-summary">
     <span><time dateTime={day.day}>{day.day}</time><span className="ib-meta"> · {day.angleCount} angles · {day.claimCount} contributions</span>{day.summaryLabel&&<span className="ib-meta ib-day-headline">{day.summaryLabel}{day.materialComparisons>0?' · '+day.materialComparisons+' material comparison'+(day.materialComparisons===1?'':'s'):''}{day.sourceCorrections>0?' · '+day.sourceCorrections+' source correction'+(day.sourceCorrections===1?'':'s'):''}</span>}<span className="ib-day-headline">{day.summary}</span>{summaryLimit>2&&day.angles.flatMap(a=>a.contributions).filter(c=>c.text!==day.summary).slice(0,summaryLimit-1).map(c=><span key={c.key} className="ib-meta ib-day-headline">{c.text}</span>)}</span>
     <span aria-hidden="true" className="ib-day-icon"><span className="ib-day-plus">+</span><span className="ib-day-minus">−</span></span>
    </summary>
    {openDays.has(day.day)&&Number.isInteger(day.sourceCount)&&<p className="ib-meta">{day.sourceCount} source reports{day.creditedAgencyCount>0?' · '+day.creditedAgencyCount+' credited agencies':''} · not a measure of independent corroboration</p>}
    {openDays.has(day.day)&&day.angles.map(group=><section key={group.label} className="ib-day-angle" aria-label={group.label}>
     <strong className="ib-category">{group.label}</strong>
     {group.contributions.map(claim=><div className="ib-day-claim" key={claim.key}>
      <p>{claim.text}</p>
      {claim.developments?.map(change=><div className="ib-material-change" key={change.priorKey+change.fields.join(',')}><span className="ib-meta">Different reported {change.fields.join(', ')} · compare earlier source ({new Date(change.priorReportedAt).toISOString().slice(0,10)})</span><p>{change.priorText}</p>{safeReportUrl(change.priorUrl)&&<a href={safeReportUrl(change.priorUrl)} target="_blank" rel="noopener noreferrer">Earlier report</a>}</div>)}
      {claim.differingPosition&&<span className="ib-meta" title="Source assertions differ; independent verification is not established">↔ Differing reported position</span>}
      {(claim.modality||claim.polarity)&&<span className="ib-meta">{[claim.modality,claim.polarity==='negative or qualified'?claim.polarity:null].filter(Boolean).join(' · ')}</span>}
      <SourceDisclosure key={claim.key} claim={claim}/>
     </div>)}
    </section>)}
   </details>
  </li>)}</ol>:<span className="ib-meta">No dated distinct contributions in this edition.</span>}
  {days.length>limit&&focusedIndex<limit&&<button className="ib-meta" type="button" aria-expanded={showAll} onClick={()=>setShowAll(old=>!old)}>{showAll?'Show fewer days':'Show all '+days.length+' days'}</button>}
 </section>;
}

function SourceDisclosure({claim}){
 const [open,setOpen]=useState(false);
 return <details onToggle={event=>setOpen(event.currentTarget.open)}><summary>{claim.sources.length} source{claim.sources.length===1?'':'s'}</summary>
  {open&&<ul>{claim.sources.map(row=>{const url=safeReportUrl(row.url);return <li key={row.url+'-'+row.publishedAt}>{url?<a href={url} target="_blank" rel="noopener noreferrer">{row.publisher||row.title}</a>:<span>{row.publisher||row.title}</span>} · <time dateTime={new Date(row.publishedAt).toISOString()}>{new Date(row.publishedAt).toLocaleString()}</time>{row.originEvidence?.agency?<span className="ib-meta"> · Agency credit: {row.originEvidence.agency} ({row.originEvidence.kind})</span>:row.reportingOrigin?<span className="ib-meta"> · Publisher-origin estimate: {row.reportingOrigin}</span>:<span className="ib-meta"> · Origin unverified</span>}{row.acquisitionFeedUrls?.length>0&&<span className="ib-meta" title={row.acquisitionFeedUrls.join("\n")}> · {row.acquisitionFeedUrls.length} acquired feed{row.acquisitionFeedUrls.length===1?"":"s"}</span>}{claim.sourceStatements?.filter(s=>s.url===row.url&&s.publishedAt===row.publishedAt&&s.text!==claim.text).map(s=><p key={s.text} className="ib-meta">{s.text}</p>)}</li>;})}</ul>}
 </details>;
}

export default React.memo(InsightDayTimeline);
