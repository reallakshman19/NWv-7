import React from 'react';
export default function InsightSourceRevisions({revisions,cutoff}){
 const visible=(Array.isArray(revisions)?revisions:[]).filter(r=>r.publishedAt>=cutoff&&r.beforeObservedAt>=cutoff&&r.afterObservedAt>=cutoff);
 if(!visible.length)return null;
 return <details className="ib-source-revisions"><summary>{visible.length} article update{visible.length===1?'':'s'}</summary>
  <p className="ib-meta">Earlier and later versions of the same article. An edit does not necessarily mean a factual correction.</p>
  {visible.map(r=><section key={r.url+':'+r.afterObservedAt}>
   <strong>{r.publisher||'Source article'}</strong>
   <p className="ib-meta">Earlier version seen: {new Date(r.beforeObservedAt).toLocaleString()}</p>
   <p>{r.before.title}</p><p>{r.before.summary}</p>
   <p className="ib-meta">Later version seen: {new Date(r.afterObservedAt).toLocaleString()}</p>
   <p>{r.after.title}</p><p>{r.after.summary}</p>
   {/^(https?):\/\//i.test(r.url)&&<a href={r.url} target="_blank" rel="noopener noreferrer">Open source article</a>}
  </section>)}
 </details>;
}
