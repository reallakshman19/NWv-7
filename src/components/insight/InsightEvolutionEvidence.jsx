import React,{useState} from 'react';
const safeUrl=value=>{try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}};
const labelFor=(url,sources)=>sources.get(url)?.publisher||sources.get(url)?.title||(safeUrl(url)?new URL(url).hostname:'Source report');
const basisLabels={
 'distinctive episode phrase with separate source-local context':'Reports share a specific development and related context',
 'explicitly reported response with common named participants and local development phrase':'Reports describe a response involving the same participants',
 'typed source-local event reference':'Reports refer to a specific development'
};
export default function InsightEvolutionEvidence({evolution,days}){
 const [open,setOpen]=useState(false);
 if(!evolution||!Array.isArray(evolution.paths))return null;
 const sources=new Map(days.flatMap(day=>day.angles.flatMap(a=>a.contributions.flatMap(c=>c.sources.map(s=>[s.url,s])))));
 const visible=new Set(sources.keys());
 const paths=evolution.paths.filter(p=>visible.has(p.url)&&(!p.via||visible.has(p.via)));
 const occurrences=(evolution.occurrenceGroups||[]).filter(g=>g.reportUrls.some(url=>visible.has(url)));
 if(!paths.length)return null;
 const verified=occurrences.filter(g=>g.status==='verified-same-occurrence'&&g.reportUrls.filter(url=>visible.has(url)).length>1).length;
 const groups=new Map();
 if(open)for(const path of paths){const list=groups.get(path.basis)||[];list.push(path);groups.set(path.basis,list);}
 const reportLink=url=>{const source=sources.get(url),link=safeUrl(url);return link?<a href={link} target="_blank" rel="noopener noreferrer">{source?.title||labelFor(url,sources)}</a>:<span>{source?.title||labelFor(url,sources)}</span>;};
 return <details className="ib-evolution-evidence" onToggle={event=>setOpen(event.currentTarget.open)}><summary>How these reports are connected · {paths.length} links</summary>
  <p className="ib-meta">{verified?verified+' report groups identified as covering the same event.':'No groups confirmed as covering the exact same event.'} Related reports can cover different developments within the same story.</p>
  {open&&[...groups].map(([basis,items])=><details key={basis} className="ib-relation-group"><summary>{basisLabels[basis]||'Other source links'} ({items.length})</summary><details className="ib-meta"><summary>Technical source details</summary>{basis}</details><ul>{items.map((p,i)=><li className="ib-relation-link" key={p.url+':'+i}><span className="ib-meta">{labelFor(p.url,sources)}</span> · {reportLink(p.url)}{safeUrl(p.via)&&<p>Supporting report: {reportLink(p.via)}</p>}</li>)}</ul></details>)}
 </details>;
}
