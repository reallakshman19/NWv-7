import React from 'react';
// Only render precomputed source-custodied differences. No network or inference.
const linkable=url=>typeof url==='string'&&/^https?:\/\//i.test(url);
const stageLabels={prospective:'Possible appointment',approved:'Parliamentary approval',inaugurated:'Swearing-in or taking office',assurance:'Court assurance',permission:'Court permission',ratified:'Ratification',assent:'Assent'};
const stageLabel=value=>stageLabels[value]||String(value||'').replace(/[-_]/g,' ');
const reportDate=value=>new Date(value).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function InsightKnowledgeSummary({knowledge,milestones,cutoff}){
 if(knowledge?.version!==1||!Array.isArray(knowledge.differences))return null;
 const phases=(milestones||[]).filter(d=>d.before?.reportedAt>=cutoff&&d.after?.reportedAt>=cutoff&&d.before.reportedAt<d.after.reportedAt&&linkable(d.before.url)&&linkable(d.after.url));
 const changes=knowledge.differences.filter(d=>d.before?.reportedAt>=cutoff&&d.after?.reportedAt>=cutoff&&d.before.reportedAt<d.after.reportedAt&&linkable(d.before.url)&&linkable(d.after.url));
 const newDetails=(knowledge.newDetails||[]).filter(d=>d.before?.reportedAt>=cutoff&&d.after?.reportedAt>=cutoff&&d.before.reportedAt<d.after.reportedAt&&linkable(d.before.url)&&linkable(d.after.url));
 const perspectives=(knowledge.distinctPerspectives||[]).map(g=>({...g,positions:g.positions.filter(p=>p.reportedAt>=cutoff&&linkable(p.url))})).filter(g=>new Set(g.positions.map(p=>JSON.stringify(p.actor))).size>1);
 if(!phases.length&&!changes.length&&!newDetails.length&&!perspectives.length)return null;
 // Group repeated destination-stage comparisons for display only. All original
 // before/after source pairs remain visible under the disclosure.
 const phaseGroups=new Map();
 for(const phase of phases){const key=JSON.stringify([phase.family,phase.to,phase.scope]);const rows=phaseGroups.get(key)||[];rows.push(phase);phaseGroups.set(key,rows);}
 return <section aria-label="Reported knowledge differences">
  <h3>What has changed</h3>
  {phases.length>0&&<div className="ib-reported-developments"><p className="ib-meta">Developments reported by the news sources; dates are publication dates.</p>{[...phaseGroups].sort((a,b)=>b[1][0].after.reportedAt-a[1][0].after.reportedAt).map(([key,rows])=>{const d=rows[0];return <div className="ib-development" key={key}><p className="ib-meta"><time dateTime={new Date(d.after.reportedAt).toISOString()}>{reportDate(d.after.reportedAt)}</time> · {stageLabel(d.to)}</p><p><a href={d.after.url} target="_blank" rel="noreferrer">{d.after.text}</a></p><details><summary>Compare with earlier reporting ({rows.length})</summary>{rows.map((pair,i)=><div key={i} className="ib-milestone-pair"><p className="ib-meta">{reportDate(pair.before.reportedAt)} · {stageLabel(pair.from)}</p><p><a href={pair.before.url} target="_blank" rel="noreferrer">{pair.before.text}</a></p><p className="ib-meta">{reportDate(pair.after.reportedAt)} · {stageLabel(pair.to)}</p><p><a href={pair.after.url} target="_blank" rel="noreferrer">{pair.after.text}</a></p></div>)}</details></div>;})}</div>}
  {changes.length>0&&<>
   <p className="ib-meta">How the reporting changed; these comparisons are not independent confirmation.</p>
   <details><summary>{changes.length} {changes.length===1?'difference':'differences'} between reports</summary>
    {changes.map((d,i)=><div key={d.scope+':'+d.after.key+':'+i} className="ib-coverage-note">
     <p><strong>{d.fields.join(', ')}</strong></p>
     <p>Earlier: <a href={d.before.url} target="_blank" rel="noreferrer">{d.before.text}</a></p>
     <p>Later: <a href={d.after.url} target="_blank" rel="noreferrer">{d.after.text}</a></p>
    </div>)}
   </details>
  </>}
  {newDetails.length>0&&<details><summary>New details in the reporting ({newDetails.length})</summary>{newDetails.map((d,i)=><div key={d.scope+':'+i}><p className="ib-meta">New information about {d.fields.join(', ')}; not mentioned in the earlier report.</p><p><a href={d.after.url} target="_blank" rel="noreferrer">{d.after.text}</a> · <a href={d.before.url} target="_blank" rel="noreferrer">Earlier source</a></p></div>)}</details>}
  {perspectives.length>0&&<details><summary>Different views reported ({perspectives.length} topics)</summary>{perspectives.map(g=><div key={g.scope} className="ib-coverage-note">{g.positions.map(p=><p key={p.url+p.key+p.reportedAt}><strong>{p.actor.join(' ')}</strong> — <a href={p.url} target="_blank" rel="noreferrer">{p.text}</a></p>)}</div>)}<p className="ib-meta">These are reported views, not independent confirmation of a disagreement.</p></details>}
 </section>;
}

export default React.memo(InsightKnowledgeSummary);
