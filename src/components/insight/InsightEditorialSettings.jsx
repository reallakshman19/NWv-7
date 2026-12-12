import React,{useState} from 'react';
import {editorialCriteria,normalizeEditorialWeights} from '../../services/insightEditorialPool.js';
const labels={importance:'Historical rank',materialDifferences:'Reported changes',perspectives:'Stakeholder positions',continuity:'Contribution days',sourceCustody:'Typed source custody',recency:'Recency'};
export default function InsightEditorialSettings({publishedWeights,activeWeights,count,loading,error,onApply,onReset}){
 const [draft,setDraft]=useState(()=>Object.fromEntries(editorialCriteria.map(k=>[k,(activeWeights||publishedWeights)[k]*100])));
 const weights=normalizeEditorialWeights(draft);
 return <details className="ib-coverage-note"><summary>Editorial ranking settings</summary>
 <p className="ib-meta">Personal ranking of all {count} published eligible briefings, grouped into distinct issue cards; not a change to Main or the producer's editorial policy.</p>
 {editorialCriteria.map(k=><label key={k} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBlock:6}}>{labels[k]} <input aria-label={labels[k]+' weight'} type="number" min="0" max="100" step="1" value={draft[k]} style={{width:'5rem'}} onChange={e=>setDraft(old=>({...old,[k]:e.target.value===''?0:Math.min(100,Math.max(0,Number(e.target.value)))}))}/></label>)}
 <p className="ib-meta">Weights are normalized to 100%. Source facts and relationships do not change.</p>
 <button type="button" disabled={!weights||loading} onClick={()=>onApply(weights)}>{loading?'Loading candidates…':'Apply ranking'}</button>{' '}
 <button type="button" onClick={()=>{setDraft(Object.fromEntries(editorialCriteria.map(k=>[k,publishedWeights[k]*100])));onReset();}}>Use published ranking</button>
 {error&&<p role="status">{error} — published ranking remains available.</p>}
 </details>;
}
