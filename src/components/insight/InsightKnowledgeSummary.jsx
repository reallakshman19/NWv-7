import React from 'react';
// Only render precomputed source-custodied differences. No network or inference.
const linkable=url=>typeof url==='string'&&/^https?:\/\//i.test(url);
function InsightKnowledgeSummary({knowledge,milestones,cutoff}){
 if(knowledge?.version!==1||!Array.isArray(knowledge.differences))return null;
 const phases=(milestones||[]).filter(d=>d.before?.reportedAt>=cutoff&&d.after?.reportedAt>=cutoff&&d.before.reportedAt<d.after.reportedAt&&linkable(d.before.url)&&linkable(d.after.url));
 const changes=knowledge.differences.filter(d=>d.before?.reportedAt>=cutoff&&d.after?.reportedAt>=cutoff&&d.before.reportedAt<d.after.reportedAt&&linkable(d.before.url)&&linkable(d.after.url));
 const newDetails=(knowledge.newDetails||[]).filter(d=>d.before?.reportedAt>=cutoff&&d.after?.reportedAt>=cutoff&&d.before.reportedAt<d.after.reportedAt&&linkable(d.before.url)&&linkable(d.after.url));
 const perspectives=(knowledge.distinctPerspectives||[]).map(g=>({...g,positions:g.positions.filter(p=>p.reportedAt>=cutoff&&linkable(p.url))})).filter(g=>new Set(g.positions.map(p=>JSON.stringify(p.actor))).size>1);
 return <section aria-label="Reported knowledge differences">
  <h3>What has changed</h3>
  {phases.length>0&&<div className="ib-coverage-note"><strong>Reported procedural developments</strong>{phases.map((d,i)=><div key={d.family+':'+i}><p>{d.from} → {d.to}</p><p><a href={d.before.url} target="_blank" rel="noreferrer">{d.before.text}</a> · <a href={d.after.url} target="_blank" rel="noreferrer">{d.after.text}</a></p></div>)}<span className="ib-meta">Order of reports, not independently verified event outcomes.</span></div>}
  {!changes.length?<p className="ib-meta">No additional comparable claim changes established; see developments by day.</p>:<>
   <p className="ib-meta">Reported differences, not independently established event outcomes.</p>
   <details open><summary>{changes.length} source-supported comparison{changes.length===1?'':'s'}</summary>
    {changes.map((d,i)=><div key={d.scope+':'+d.after.key+':'+i} className="ib-coverage-note">
     <p><strong>{d.fields.join(', ')}</strong></p>
     <p>Earlier: <a href={d.before.url} target="_blank" rel="noreferrer">{d.before.text}</a></p>
     <p>Later: <a href={d.after.url} target="_blank" rel="noreferrer">{d.after.text}</a></p>
    </div>)}
   </details>
  </>}
  {newDetails.length>0&&<details><summary>Newly stated information ({newDetails.length})</summary>{newDetails.map((d,i)=><div key={d.scope+':'+i}><p className="ib-meta">Newly specified {d.fields.join(', ')}; earlier source did not specify it.</p><p><a href={d.after.url} target="_blank" rel="noreferrer">{d.after.text}</a> · <a href={d.before.url} target="_blank" rel="noreferrer">Earlier source</a></p></div>)}</details>}
  {perspectives.length>0&&<details><summary>Different reported stakeholder positions ({perspectives.length} shared scopes)</summary>{perspectives.map(g=><div key={g.scope} className="ib-coverage-note">{g.positions.map(p=><p key={p.url+p.key+p.reportedAt}><strong>{p.actor.join(' ')}</strong> — <a href={p.url} target="_blank" rel="noreferrer">{p.text}</a></p>)}</div>)}<p className="ib-meta">Source assertions about shared stated scope; not proof of disagreement or independent confirmation.</p></details>}
 </section>;
}

export default React.memo(InsightKnowledgeSummary);
