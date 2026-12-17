import React,{useMemo,useState} from 'react';
import {useStoryFirstDetail} from '../../hooks/useStoryFirstPublication.js';
import {buildInsightIdentifierProfile,compareInsightIdentifierProfiles} from '../../services/insightIdentifierVenn.mjs';
import './InsightIdentifierVenn.css';

const display=e=>e?.link?<a href={e.link} target="_blank" rel="noopener noreferrer" title={e.origin}>{e.value}{e.origin==='Headline only'&&<span className="ib-meta"> (headline)</span>}</a>:e?.value||<span className="ib-meta">Not evidenced</span>;
const points=n=>Number.isInteger(n)?n:n.toFixed(2);

export default function InsightIdentifierVenn({story,detail,stories,recommended=[]}){
 const [expanded,setExpanded]=useState(false);
 const [selected,setSelected]=useState('');
 const candidates=useMemo(()=>{
  const preferred=new Set(recommended.map(x=>x.storyId));
  return [...new Map(stories.filter(x=>x?.id&&x.id!==story.id&&x.detail).map(x=>[x.id,x])).values()]
   .sort((a,b)=>Number(preferred.has(b.id))-Number(preferred.has(a.id)));
 },[stories,story.id,recommended]);
 const candidate=expanded?candidates.find(s=>s.id===selected):null;
 const second=useStoryFirstDetail(candidate);
 const comparison=useMemo(()=>detail&&second.detail&&candidate?compareInsightIdentifierProfiles(
  buildInsightIdentifierProfile(story,detail),buildInsightIdentifierProfile(candidate,second.detail)):null,[story,detail,candidate,second.detail]);
 if(!candidates.length)return null;
 return <details className="ib-coverage-note ib-venn" onToggle={e=>setExpanded(e.currentTarget.open)}>
  <summary>Compare identifiers · Venn diagram</summary>
  <p className="ib-meta">See which published identifiers overlap and which differ. This comparison does not merge stories or change ranking.</p>
  {expanded&&<>
   <label className="ib-venn-select">Compare this briefing with
    <select aria-label="Second briefing" value={candidate?.id??''} onChange={e=>setSelected(e.target.value)}>
     <option value="">Choose a briefing from this edition</option>
     {candidates.map(s=><option key={s.id} value={s.id}>{s.rankedTitle||s.title}</option>)}
    </select>
   </label>
   {candidate&&(second.loading||!detail&&!second.error)&&<p role="status">Loading comparison evidence…</p>}
   {second.error&&<p role="status">Comparison evidence unavailable. <button type="button" onClick={second.retry}>Retry</button></p>}
   {comparison&&<>
    <div className="ib-venn-pair"><span><b>A:</b> {story.title}</span><span><b>B:</b> {candidate.title}</span></div>
    <figure className="ib-venn-figure">
     <svg viewBox="0 0 360 155" role="img" aria-label={comparison.leftOnly+' only in A, '+comparison.shared+' shared, '+comparison.rightOnly+' only in B'}>
      <circle cx="135" cy="76" r="71" className="ib-venn-circle ib-venn-first"/>
      <circle cx="225" cy="76" r="71" className="ib-venn-circle ib-venn-second"/>
      <text x="103" y="67" textAnchor="middle">A only</text><text x="103" y="91" textAnchor="middle">{comparison.leftOnly}</text>
      <text x="180" y="67" textAnchor="middle">Shared</text><text x="180" y="91" textAnchor="middle">{comparison.shared}</text>
      <text x="257" y="67" textAnchor="middle">B only</text><text x="257" y="91" textAnchor="middle">{comparison.rightOnly}</text>
     </svg>
     <figcaption>{comparison.shared} of 12 identifier slots match · {comparison.neither} lack evidence on both sides. Circle areas do not encode counts.</figcaption>
    </figure>
    <p className="ib-meta">Shared weight: {points(comparison.base)} base → {points(comparison.adjusted)} adjusted{comparison.pending?' (some context points not scored)':''}.
      {' '}{comparison.dayNumber===null?'Publication gap unknown.':'Publication day '+comparison.dayNumber+' · context factor '+Math.round(comparison.factor*100)+'%.'}
      {' '}Explicit incident dates do not decay. Report day and window are context only.</p>
    {comparison.conflict&&<p role="status" className="ib-venn-warning">The sources give different incident dates, site identifiers, or occurrence types. Do not treat this as the same incident based on overlap.</p>}
    <div className="ib-venn-identifiers" aria-label="Identifier evidence">
     {['Location','Who','What','When'].map(group=><section key={group} className="ib-venn-group" aria-label={group+' identifiers'}>
      <h3>{group}</h3>
      <dl>{comparison.rows.filter(r=>r.group===group).map(r=><div key={r.id} className="ib-venn-row" data-overlap={r.matching?'shared':undefined}>
       <dt>{r.label}{r.matching&&<span>{r.withheld?' · Same calendar date, no identity points':' · Shared'}</span>}</dt>
       <dd><b>A</b> {display(r.a)}</dd><dd><b>B</b> {display(r.b)}</dd>
      </div>)}</dl>
     </section>)}
    </div>
   </>}
  </>}
 </details>;
}
