import React,{useEffect,useMemo,useRef,useState} from 'react';
import '../../styles/InsightDayTimeline.css';
function safeReportUrl(value){try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}}
function InsightDayTimeline({days,information,cutoff,evidenceMode,focusAngle,timelineLimit,summaryLimit}){
 const root=useRef(null),[showAll,setShowAll]=useState(false);
 const firstByDay=useMemo(()=>new Map((information?.chronology||[]).filter(d=>!Number.isFinite(cutoff)||d.lead?.reportedAt>=cutoff).map(d=>[d.day,d])),[information,cutoff]);
 const focusedIndex=focusAngle?days.findIndex(day=>day.angles.some(a=>a.label===focusAngle)):-1;
 const limit=Number.isInteger(timelineLimit)&&timelineLimit>0?timelineLimit:days.length;
 const shown=showAll||focusedIndex>=limit?days:days.slice(0,limit);
 useEffect(()=>{if(!focusAngle)return;const targetDay=days.find(day=>day.angles.some(a=>a.label===focusAngle));const target=[...(root.current?.querySelectorAll('.ib-day-disclosure')||[])].find(el=>el.dataset.day===targetDay?.day);if(target){target.open=true;target.querySelector('summary')?.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}},[focusAngle,days,showAll]);
 return <section ref={root} className="ib-compact-timeline" aria-label="Story timeline">
  <h3>Story timeline <span className="ib-meta" title="Publication dates in UTC, not verified event dates">ⓘ</span></h3>
  {shown.length?<ol>{shown.map(day=><li key={day.day}>
   <TimelineDay day={day} briefing={firstByDay.get(day.day)} hasBriefing={Boolean(information?.chronology)} evidenceMode={evidenceMode} summaryLimit={summaryLimit}/>
  </li>)}</ol>:<span className="ib-meta">No dated distinct contributions in this edition.</span>}
  {days.length>limit&&focusedIndex<limit&&<button className="ib-meta" type="button" aria-expanded={showAll} onClick={()=>setShowAll(old=>!old)}>{showAll?'Show fewer days':'Show all '+days.length+' days'}</button>}
 </section>;
}

const TimelineDay=React.memo(function TimelineDay({day,briefing,hasBriefing,evidenceMode,summaryLimit}){
 const [open,setOpen]=useState(false);
 const lead=briefing?.lead?.text||(hasBriefing?'Additional reporting; no distinct contribution identified for this day.':day.summary);
 const newKeys=useMemo(()=>new Set(briefing?.firstContributionKeys||[]),[briefing]);
 const newAngles=useMemo(()=>new Map((briefing?.firstAngles||[]).filter(a=>day.angles.some(g=>g.label===a.label&&g.contributions.some(c=>c.key===a.key&&c.sources.some(s=>s.url===a.url&&s.publishedAt===a.reportedAt)))).map(a=>[a.label,a])),[briefing,day]);
 const angleLabels=[...newAngles.keys()];
 return <details className="ib-day-disclosure" data-day={day.day} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary className="ib-day-summary" onClick={event=>{if(!event.defaultPrevented)setOpen(!event.currentTarget.parentElement.open);}}>
     <span><time dateTime={day.day}>{day.day}</time><span className="ib-meta"> · {briefing?briefing.contributionCount+' first-observed contributions':hasBriefing?'Additional reporting':day.angleCount+' angles · '+day.claimCount+' contributions'}</span>{day.summaryLabel&&<span className="ib-meta ib-day-headline">{day.summaryLabel}{evidenceMode!=='source-witnessed'&&day.materialComparisons>0?' · '+day.materialComparisons+' material comparison'+(day.materialComparisons===1?'':'s'):''}{day.sourceCorrections>0?' · '+day.sourceCorrections+' source correction'+(day.sourceCorrections===1?'':'s'):''}</span>}{angleLabels.length>1&&<span className="ib-meta ib-day-headline">{angleLabels.length} angles with new reporting · {angleLabels.slice(0,Math.max(1,summaryLimit-1)).join(' / ')}{angleLabels.length>Math.max(1,summaryLimit-1)?' / …':''}</span>}<span className="ib-day-headline">{lead}</span>{summaryLimit>2&&day.angles.flatMap(a=>a.contributions).filter(c=>c.text!==lead&&(!hasBriefing||newKeys.has(c.key))).slice(0,summaryLimit-1).map(c=><span key={c.key} className="ib-meta ib-day-headline">{c.text}</span>)}</span>
     <span aria-hidden="true" className="ib-day-icon"><span className="ib-day-plus">+</span><span className="ib-day-minus">−</span></span>
    </summary>
    {open&&Number.isInteger(day.sourceCount)&&<p className="ib-meta">{day.sourceCount} source reports{day.creditedAgencyCount>0?' · '+day.creditedAgencyCount+' credited agencies':''} · not a measure of independent corroboration</p>}
    {open&&day.angles.map(group=><section key={group.label} className="ib-day-angle" aria-label={group.label}>
     <strong className="ib-category">{group.label}</strong>
     {newAngles.has(group.label)&&safeReportUrl(newAngles.get(group.label).url)&&<p className="ib-meta"><a href={safeReportUrl(newAngles.get(group.label).url)} target="_blank" rel="noopener noreferrer">First-observed contribution source</a> · {newAngles.get(group.label).contributions} newly observed contribution{newAngles.get(group.label).contributions===1?'':'s'}</p>}
     {group.contributions.map(claim=><div className="ib-day-claim" key={claim.key}>
      <p>{claim.text}</p>
      {claim.developments?.map(change=><div className="ib-material-change" key={change.priorKey+change.fields.join(',')}><span className="ib-meta">{evidenceMode==='source-witnessed'?'Candidate source comparison: ':'Different reported '}{change.fields.join(', ')} · compare earlier source ({new Date(change.priorReportedAt).toISOString().slice(0,10)})</span><p>{change.priorText}</p>{safeReportUrl(change.priorUrl)&&<a href={safeReportUrl(change.priorUrl)} target="_blank" rel="noopener noreferrer">Earlier report</a>}</div>)}
      {claim.differingPosition&&<span className="ib-meta" title="Source assertions differ; independent verification is not established">↔ Differing reported position</span>}
      {(claim.modality||claim.polarity)&&<span className="ib-meta">{[claim.modality,claim.polarity==='negative or qualified'?claim.polarity:null].filter(Boolean).join(' · ')}</span>}
      <SourceDisclosure key={claim.key} claim={claim}/>
     </div>)}
    </section>)}
   </details>;
});

function SourceDisclosure({claim}){
 const [open,setOpen]=useState(false);
 return <details onToggle={event=>setOpen(event.currentTarget.open)}><summary>{claim.sources.length} source{claim.sources.length===1?'':'s'}</summary>
  {open&&<ul>{claim.sources.map(row=>{const url=safeReportUrl(row.url);return <li key={row.url+'-'+row.publishedAt}>{url?<a href={url} target="_blank" rel="noopener noreferrer">{row.publisher||row.title}</a>:<span>{row.publisher||row.title}</span>} · <time dateTime={new Date(row.publishedAt).toISOString()}>{new Date(row.publishedAt).toLocaleString()}</time>{row.originEvidence?.agency?<span className="ib-meta"> · Agency credit: {row.originEvidence.agency} ({row.originEvidence.kind})</span>:row.reportingOrigin?<span className="ib-meta"> · Publisher-origin estimate: {row.reportingOrigin}</span>:<span className="ib-meta"> · Origin unverified</span>}{row.acquisitionFeedUrls?.length>0&&<span className="ib-meta" title={row.acquisitionFeedUrls.join("\n")}> · {row.acquisitionFeedUrls.length} acquired feed{row.acquisitionFeedUrls.length===1?"":"s"}</span>}{claim.sourceStatements?.filter(s=>s.url===row.url&&s.publishedAt===row.publishedAt&&s.text!==claim.text).map(s=><p key={s.text} className="ib-meta">{s.text}</p>)}</li>;})}</ul>}
 </details>;
}

export default React.memo(InsightDayTimeline);
