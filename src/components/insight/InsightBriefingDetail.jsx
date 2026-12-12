import InsightQualification from './InsightQualification.jsx';
import InsightAngleLabel from './InsightAngleLabel.jsx';
import InsightStoryAngles from './InsightStoryAngles.jsx';
import {principalStoryAngleEvidence} from '../../services/insightOverviewIntelligence.js';
import {claimQualification} from '../../services/insightQualification.js';
import {withinInsightHistoryWindow,isInsightHistoricalReport} from '../../services/insightRetention.js';
import React,{useMemo} from 'react';
import InsightReaderMedia from './InsightReaderMedia.jsx';
import InsightCrispSummary from './InsightCrispSummary.jsx';
import InsightStoryBriefing from './InsightStoryBriefing.jsx';
import InsightCompactTimeline from './InsightCompactTimeline.jsx';
import InsightReaderActions from './InsightReaderActions.jsx';
import {assignInsightMedia,selectInsightHeroMedia} from '../../services/insightReaderPresentation.js';
import {projectSourceVersions} from '../../services/insightSourceVersions.js';

import InsightEditorialOverview,{ReportLink,Publication,ReportedChanges} from './InsightEditorialOverview.jsx';
import {createEditorialViewProjection,reportChronology,storyAngleHistory,compareStoryAngleHistory} from '../../services/insightEditorialBrief.js';
function ReportRow({row, excerpt=false, claims=[], versions=[], media}) {
  return <li className="ib-report">
    <InsightReaderMedia row={media} placement="timeline"/>
    <div className="ib-meta">{row.publisher} · <Publication row={row}/>{row.hidden&&<InsightQualification kind="repeat">Suppressed report (excluded from reading count)</InsightQualification>}</div>
    <ReportLink row={row}/>
    {row.threadReference&&<InsightQualification kind="related">{(row.threadReference.relation==='same'?'Direct occurrence reference':'Story-thread reference; same occurrence not established')+' · '+row.threadReference.reason}</InsightQualification>}
    {row.suppressionReason && <InsightQualification kind="repeat">{row.suppressionReason==='TIER_C_FALLBACK_SUPPRESSED'?'Associated coverage excluded from ranking by source policy; not classified as a duplicate.':'Suppression: '+row.suppressionReason.replaceAll('_',' ').toLowerCase()+' · linked to retained report'}</InsightQualification>}
    {row.attributedOrigin && <span className="ib-meta">{row.attributedOrigin}{row.relay&&<InsightQualification kind="related">Relay link, not direct agency source</InsightQualification>}</span>}
    {claims.length>0?<InsightQualification>{[...new Set(claims.map(claimQualification).filter(Boolean))].join(' · ')}</InsightQualification>:excerpt && row.excerpt && <p>{row.excerpt}</p>}
    {versions.length>0&&<details><summary>Earlier article versions ({versions.length})</summary><InsightQualification>Observed publisher text, not independent reports or verified factual changes.</InsightQualification>{versions.map((revision,index)=><div key={revision.revisionId+'-'+index}><p className="ib-meta"><Publication row={revision}/> · observed {new Date(revision.observedAt).toLocaleString()} · replaced {new Date(revision.replacedAt).toLocaleString()}</p><strong>{revision.title}</strong><p>{revision.summary}</p></div>)}</details>}
  </li>;
}
export default function InsightBriefingDetail({event, view, setView, headingRef,historyHours,observedAt,onSelectOccurrence,eventsById,showImages,summaryLimit=2,timelineLimit,publishedMedia,mediaClock=observedAt}) {
  const continuity=useMemo(()=>{
    const within=row=>withinInsightHistoryWindow(row.observedAt,observedAt,historyHours)&&(!row.source||isInsightHistoricalReport(row.source,observedAt,historyHours));
    const observations=row=>({...row,observations:(row.observations||[]).filter(within),sourceObservations:(row.sourceObservations||[]).filter(within)});
    return event.continuity?{...observations(event.continuity),history:event.continuity.history.filter(within),linked:event.continuity.linked.filter(within).map(observations),predecessors:event.continuity.predecessors.filter(within),observations:(event.continuity.observations||[]).filter(within),thread:event.continuity.thread?{...event.continuity.thread,occurrences:event.continuity.thread.occurrences.filter(row=>row.id===event.continuity.id||within(row)).map(observations)}:null}:null;
  },[event,observedAt,historyHours]);
  const projection=useMemo(()=>createEditorialViewProjection(event),[event]);
  const comparisonView=view==='Perspectives'||view==='Timeline';
  const hasEarlierCoverage=Boolean(continuity&&(continuity.sourceObservations?.length||continuity.observations?.length||continuity.linked?.length||continuity.thread?.occurrences.length>1));
  const historyView=hasEarlierCoverage||event.visibleCount>1;
  const historyGroups=useMemo(()=>{
    if(!historyView)return [];
    const eligible=row=>isInsightHistoricalReport(row,observedAt,historyHours);
    return storyAngleHistory(event,continuity,eventsById,projection).map(group=>({...group,items:group.items.flatMap(item=>{
      const observations=(item.observations||[]).filter(observation=>eligible(observation.row));
      if(!eligible(item.row)&&!observations.length)return [];
      const representative=eligible(item.row)?item:observations[0];
      return [{...item,...representative,text:representative.claim?.scope||item.text,sourceSpan:representative.claim?.span||item.sourceSpan,observations}];
    })})).filter(group=>group.items.length);
  },[event,continuity,eventsById,observedAt,historyHours,historyView,projection]);
  const changes=useMemo(()=>compareStoryAngleHistory(historyGroups),[historyGroups]);
  const reportedDifferences=comparisonView?projection.differences:[];
  const sourceVersionProjection=useMemo(()=>projectSourceVersions(event,observedAt,historyHours),[event,observedAt,historyHours]);
  const sourceVersions=sourceVersionProjection.chronology;
  const perspectiveGroups=view==='Perspectives'?projection.perspectives:[];
  const media=useMemo(()=>{
    if(!showImages)return {hero:null,details:new Map()};
    const hero=selectInsightHeroMedia(event,mediaClock,publishedMedia);
    const rows=view==='Timeline'?reportChronology(event.reports):view==='Perspectives'?projection.perspectives.flatMap(group=>group.highlights.map(item=>item.row)):[];
    const assigned=assignInsightMedia([hero,...rows].filter(Boolean),mediaClock,publishedMedia);
    if(hero)assigned.delete(hero.id);
    return {hero,details:assigned};
  },[event,projection,showImages,view,publishedMedia,mediaClock]);
  const renderedPerspectiveImages=new Set();
  return <article className="ib-detail" aria-label="Event briefing">
    <div className="ib-category">{event.topics?.find(x=>x!=='Unclassified')||'News'}</div>
    <h2 ref={headingRef} tabIndex={-1}>{event.headline}</h2>
    <div className="ib-headline-angles">{event.rankedAngleEvidence?.length?event.rankedAngleEvidence.map(({evidence},index)=><InsightAngleLabel key={index} evidence={evidence}/>):<InsightAngleLabel evidence={principalStoryAngleEvidence(event)}/>}</div>
    <section aria-label="Overview">
      <InsightReaderMedia row={media.hero} placement="detail" eager/>
      <InsightCrispSummary event={event} projection={projection} limit={summaryLimit}/>
      <InsightStoryBriefing event={event} projection={projection} continuity={continuity} eventsById={eventsById} limit={summaryLimit} onSelectOccurrence={onSelectOccurrence} historyChanges={changes}/>
      <InsightCompactTimeline event={event} limit={timelineLimit}/>
      <InsightReaderActions view={view} setView={setView}/>
      <details className="ib-evidence"><summary>Full reporting and evidence</summary><InsightEditorialOverview event={event} continuity={continuity} projection={projection} revisionCount={sourceVersionProjection.count} storyChanges={changes}/></details>
    </section>
    <section id="ib-expanded-information" aria-label={view==='Overview'?'More story details':view} hidden={view==='Overview'}>
      {view==='Timeline' && <>
        <section aria-label="Material reported changes"><h3>What changed in the reporting</h3><ReportedChanges event={event}/>{event.development&&<div className="ib-support"><p>{event.development.before.excerpt}</p><ReportLink row={event.development.before.source}/> · <Publication row={event.development.before.source}/><p>{event.development.after.excerpt}</p><ReportLink row={event.development.after.source}/> · <Publication row={event.development.after.source}/><InsightQualification>{event.development.limitation}</InsightQualification></div>}{event.correction&&<div className="ib-support"><strong>Source-marked correction</strong><p><ReportLink row={event.correction}/></p><Publication row={event.correction}/></div>}{changes.map((change,i)=><div key={'change-'+i} className="ib-support"><p>{change.before.text}</p><ReportLink row={change.before.row}/> · <Publication row={change.before.row}/><p>{change.after.text}</p><ReportLink row={change.after.row}/> · <Publication row={change.after.row}/><InsightQualification>{'Reported '+change.axes.join(', ')+' variation; not independently verified change.'}</InsightQualification></div>)}{reportedDifferences.map((group,i)=><details key={'difference-'+i}><summary>{group.possibleConflict?'Possibly opposed reporting':'Comparable reporting'}: {group.label}</summary>{group.variants.map(({row,claim},j)=><div key={j} className="ib-support"><p>{claim.scope}</p><ReportLink row={row}/> · <Publication row={row}/></div>)}<InsightQualification>Differences in reported scope or values, not proof of contradiction.</InsightQualification></details>)}{!event.development&&!event.correction&&!event.reportedChanges?.length&&!changes.length&&!reportedDifferences.length&&<InsightQualification kind="info">No material change established from the available evidence. Publication chronology remains below.</InsightQualification>}</section>
        {continuity?.history.length>0&&<section aria-label="Earlier observed story editions"><h3>Earlier coverage</h3>{continuity.history.map((row,i)=><p key={i}>{row.observedAt?new Date(row.observedAt).toLocaleString()+' · ':''}{row.headline}</p>)}<InsightQualification>Edition observations, not established factual changes.</InsightQualification></section>}
        {continuity?.predecessors.length>0&&<section aria-label="Ambiguous story lineage"><h3>Earlier stories</h3><InsightQualification>Membership changed across more than one cluster; no identity was silently inherited.</InsightQualification>{continuity.predecessors.map(row=><p key={row.id}>{row.headline}</p>)}</section>}
        {continuity?.linked.length>0&&<section aria-label="Related story history"><h3>Related reports</h3>{continuity.linked.map(row=><div key={row.id}><p>{row.headline}{row.observedAt?' · observed '+new Date(row.observedAt).toLocaleString():''}</p>{(row.evidence||[]).map((item,i)=><details key={i}><summary>Source reference: {item.key.replaceAll('|',' / ')}</summary><p><ReportLink row={item.current}/> · {item.current.publisher}</p><p><ReportLink row={item.other}/> · {item.other.publisher}</p><InsightQualification>Shared scoped reference; distinct occurrences remain separate.</InsightQualification></details>)}</div>)}<InsightQualification>Explicit story references, not evidence of the same occurrence.</InsightQualification></section>}
        {continuity?.observations.length>0&&<section aria-label="Prior source observations"><h3>Prior source observations</h3>{continuity.observations.map((row,i)=><div key={i}><ReportLink row={row.source}/> · <Publication row={row.source}/><p className="ib-meta">Observed {new Date(row.observedAt).toLocaleString()} · {row.source.publisher}</p></div>)}</section>}
        {sourceVersions.length>0&&<section aria-label="Publisher text revisions"><h3>Article revisions</h3><InsightQualification>Same article URL, versions in observation order. The current link may show revised wording. These are not independent reports or established factual changes.</InsightQualification>{sourceVersions.map(({row,versions})=><details key={row.id}><summary>{row.publisher} · {versions.length} observed or supplied versions</summary><ReportLink row={row}/>{versions.map((version,i)=><div className="ib-support" key={version.revisionId||i}><strong>{version.current?'Current supplied wording':'Earlier observed wording'}</strong><p>{version.title}</p>{version.summary&&<p>{version.summary}</p>}<p className="ib-meta"><Publication row={version}/>{version.observedAt?' · observed '+new Date(version.observedAt).toLocaleString():<InsightQualification kind="clock">Observation time unavailable</InsightQualification>}{version.replacedAt?' · replaced '+new Date(version.replacedAt).toLocaleString():''}</p></div>)}</details>)}</section>}
        <InsightQualification kind="clock">Publication chronology, oldest to newest; these are publication times, not verified occurrence times.</InsightQualification>
        <ul className="ib-reports">{reportChronology(event.reports).map(row=><ReportRow key={row.id} row={row} media={media.details.get(row.id)} versions={sourceVersionProjection.byReportId.get(row.id)}/>)}</ul>
      </>}
      {view==='Perspectives' && <>
        <InsightStoryAngles event={event}/>
        {(continuity?.thread?.occurrences.length>1||continuity?.linked.length>0||continuity?.observations.length>0||historyGroups.some(group=>group.items.some(item=>item.relatedOnly)))&&<section aria-label="Angles over time"><h3>Coverage over time</h3><InsightQualification>Related reporting, not necessarily a new development.</InsightQualification>{changes.length>0&&<details><summary>Comparable reported changes ({changes.length})</summary><InsightQualification>Different source-reported values or states, not independently established changes or contradictions.</InsightQualification>{changes.map((change,i)=><div className="ib-support" key={i}><p>{change.axes.join(', ')}</p><p>{change.before.text}</p><ReportLink row={change.before.row}/> · <Publication row={change.before.row}/><p>{change.after.text}</p><ReportLink row={change.after.row}/> · <Publication row={change.after.row}/></div>)}</details>}{historyGroups.map(group=><details key={group.kind}><summary>{group.kind} · {group.items.length} {group.items.length===1?'item':'items'}</summary>{group.items.map((item,i)=><div className="ib-support" key={i}><p>{item.text}</p><div className="ib-meta"><ReportLink row={item.row}>{item.row.publisher||'Source'}</ReportLink> · <Publication row={item.row}/><InsightQualification>{[item.historical?'Archived headline':null,item.relatedOnly?'Related coverage; identity unresolved':null,claimQualification(item.claim)].filter(Boolean).join(' · ')}</InsightQualification></div>{item.parentId&&item.parentId!==event.id&&<button type="button" onClick={()=>onSelectOccurrence?.(item.parentId)}>Read related story</button>}</div>)}</details>)}</section>}
        <InsightQualification>Reporting angles may differ without contradicting each other.</InsightQualification>
        {reportedDifferences.map((group,i)=><section className="ib-perspective" key={'difference-'+i}><h3>{group.possibleConflict?'Possibly opposed reporting':'Reported differences'} — {group.label}</h3><InsightQualification>{'Different '+group.axes.join(', ')+'; source scope may differ, not an established contradiction.'}</InsightQualification>{group.variants.map(({row,claim},j)=><div className="ib-support" key={row.id+'-'+j}><p>{claim.scope}</p>{claim.span!==claim.scope&&<details><summary>Source wording in context</summary><p>{claim.span}</p></details>}<div className="ib-meta"><ReportLink row={row}>{row.publisher}</ReportLink> · <Publication row={row}/> <InsightQualification>{claimQualification(claim)}</InsightQualification></div></div>)}</section>)}
        <details open className="ib-evidence"><summary>Source evidence</summary>{perspectiveGroups.map(group=><section className="ib-perspective" key={group.kind}><h3>{group.kind} <span className="ib-meta">· {group.rows.length} reports</span></h3>{group.highlights.map((item,i)=>{const photo=renderedPerspectiveImages.has(item.row.id)?null:media.details.get(item.row.id);renderedPerspectiveImages.add(item.row.id);return <div className="ib-support" key={i}><InsightReaderMedia row={photo} placement="perspective"/><p>{item.text}</p>{item.sourceSpan!==item.text&&<details><summary>Source wording in context</summary><p>{item.sourceSpan}</p></details>}<div className="ib-meta"><ReportLink row={item.row}>{item.row.publisher}</ReportLink> · <Publication row={item.row}/> <InsightQualification>{[claimQualification(item.claim),item.reportIds.length>1?item.reportIds.length+' matching extracted records':null,item.attributedOrigins.length>0?item.attributedOrigins.length+' attributed reporting origin(s)':null,item.unattributedReportCount>0?item.unattributedReportCount+' without agency attribution':null,item.reportIds.length>1?'Matching reports do not establish independent corroboration':null].filter(Boolean).join(' · ')}</InsightQualification></div></div>})}<details open={!group.highlights.length}><summary>Original reports ({group.rows.length})</summary><ul className="ib-reports">{group.rows.map(row=><ReportRow key={row.id} row={row} claims={group.evidenceById[row.id]} versions={sourceVersionProjection.byReportId.get(row.id)} excerpt/>)}</ul></details></section>)}</details>
      </>}
      {view==='Sources' && <>
        <p>{event.visibleCount} reports <InsightQualification>{event.reports.length+' available source records · '+(event.hiddenCount-(event.policyExcludedCount||0))+' repeats · '+(event.policyExcludedCount||0)+' policy-excluded reports · '+event.missingCount+' referenced records unavailable'}</InsightQualification></p>
        <ul className="ib-reports">{event.reports.map(row=><ReportRow key={row.id} row={row} versions={sourceVersionProjection.byReportId.get(row.id)}/>)}</ul>
        <InsightQualification>{'Existing engine rank '+(event.rank+1)+'. '+(Number.isFinite(event.score)?'Ranking score '+event.score.toFixed(3)+'. ':'')+'Ranking does not establish factual accuracy.'}</InsightQualification>
      </>}
    </section>
    {continuity?.thread?.occurrences.length>1&&<details className="ib-coverage"><summary>Related coverage ({continuity.thread.occurrences.length})</summary><InsightQualification kind="related">{'Links are provisional unless explicitly established. Observation times are not event times. Identity basis: '+continuity.thread.basis+'.'}</InsightQualification>{continuity.thread.occurrences.map(row=><div className="ib-support" key={row.id}><p>{row.id===continuity.id?'Current occurrence: ':''}{row.headline}</p>{row.source&&<div className="ib-meta"><ReportLink row={row.source}/> · {row.source.publisher} · <Publication row={row.source}/></div>}{row.parentId&&row.id!==continuity.id&&<button type="button" onClick={()=>onSelectOccurrence?.(row.parentId)}>Read related story</button>}</div>)}</details>}
    {continuity?.threadAmbiguous&&<InsightQualification>Several explicit story references are present; continuing-story identity is unresolved.</InsightQualification>}
  </article>;
}
