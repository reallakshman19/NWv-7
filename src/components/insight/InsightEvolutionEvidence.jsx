import React from 'react';
export default function InsightEvolutionEvidence({evolution,days}){
 if(!evolution||!Array.isArray(evolution.paths))return null;
 const visible=new Set(days.flatMap(day=>day.angles.flatMap(a=>a.contributions.flatMap(c=>c.sources.map(s=>s.url)))));
 const paths=evolution.paths.filter(p=>visible.has(p.url)&&(!p.via||visible.has(p.via)));
 const occurrences=(evolution.occurrenceGroups||[]).filter(g=>g.reportUrls.some(url=>visible.has(url)));
 if(!paths.length)return null;
 return <details className="ib-evolution-evidence"><summary>Story relationship evidence · {paths.length} links</summary>
  <p className="ib-meta">Source-supported story membership is distinct from occurrence identity. {occurrences.filter(g=>g.status==='verified-same-occurrence'&&g.reportUrls.filter(url=>visible.has(url)).length>1).length} verified multi-report occurrence groups in this view. Other occurrence identities remain unresolved.</p>
  <ul>{paths.map(p=><li key={p.url}><a href={p.url} target="_blank" rel="noopener noreferrer">Source report</a> · {p.basis}{p.via&&<> · <a href={p.via} target="_blank" rel="noopener noreferrer">Supporting report</a></>}</li>)}</ul>
 </details>;
}
