import React from 'react';
// Only render precomputed source-custodied differences. No network or inference.
const linkable=url=>typeof url==='string'&&/^https?:\/\//i.test(url);
export default function InsightKnowledgeSummary({knowledge,cutoff}){
 if(knowledge?.version!==1||!Array.isArray(knowledge.differences))return null;
 const changes=knowledge.differences.filter(d=>d.before?.reportedAt>=cutoff&&d.after?.reportedAt>=cutoff&&d.before.reportedAt<d.after.reportedAt&&linkable(d.before.url)&&linkable(d.after.url));
 return <section aria-label="Reported knowledge differences">
  <h3>What has changed</h3>
  {!changes.length?<p className="ib-meta">No comparable material difference established from the available source claims.</p>:<>
   <p className="ib-meta">Reported differences, not independently established event outcomes.</p>
   <details open><summary>{changes.length} source-supported comparison{changes.length===1?'':'s'}</summary>
    {changes.map((d,i)=><div key={d.scope+':'+d.after.key+':'+i} className="ib-coverage-note">
     <p><strong>{d.fields.join(', ')}</strong></p>
     <p>Earlier: <a href={d.before.url} target="_blank" rel="noreferrer">{d.before.text}</a></p>
     <p>Later: <a href={d.after.url} target="_blank" rel="noreferrer">{d.after.text}</a></p>
    </div>)}
   </details>
  </>}
 </section>;
}
