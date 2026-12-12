import React from 'react';
export default function InsightSourceRevisions({revisions,cutoff}){
 const visible=(Array.isArray(revisions)?revisions:[]).filter(r=>r.publishedAt>=cutoff&&r.beforeObservedAt>=cutoff&&r.afterObservedAt>=cutoff);
 if(!visible.length)return null;
 return <details className="ib-source-revisions"><summary>{visible.length} observed source text revision{visible.length===1?'':'s'}</summary>
  <p className="ib-meta">Archive observations of the same article. These times are not event dates or evidence of a factual correction.</p>
  {visible.map(r=><section key={r.url+':'+r.afterObservedAt}>
   <strong>{r.publisher||'Source article'}</strong>
   <p className="ib-meta">Earlier observation: {new Date(r.beforeObservedAt).toLocaleString()}</p>
   <p>{r.before.title}</p><p>{r.before.summary}</p>
   <p className="ib-meta">Later observation: {new Date(r.afterObservedAt).toLocaleString()}</p>
   <p>{r.after.title}</p><p>{r.after.summary}</p>
   {/^(https?):\/\//i.test(r.url)&&<a href={r.url} target="_blank" rel="noopener noreferrer">Open source article</a>}
  </section>)}
 </details>;
}
