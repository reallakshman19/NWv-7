import React,{useState} from 'react';
import {normalizeResearchAction,adjustResearchHistory} from './corporateActionAdjustment.js';
const storage='nw-market-research-actions-v1',watchStorage='nw-market-exact-watchlist-v1';
function read(key){try{const parsed=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(parsed)?parsed:[];}catch{return [];}}
export function ExactWatchlist({onSelect,active}){
  const [items,setItems]=useState(()=>read(watchStorage)),[status,setStatus]=useState('');
  function save(next){try{localStorage.setItem(watchStorage,JSON.stringify(next));setItems(next);setStatus('Saved on this device.');}catch(e){setStatus('Could not save: '+e.message);}}
  return <details><summary>Exact listing watchlist ({items.length})</summary>
    {active&&<button type="button" onClick={()=>save([...items.filter(x=>x.id!==active.id),{id:active.id,key:active.key}])}>Watch selected exact listing</button>}
    {items.map(x=><p key={x.id}><button type="button" onClick={()=>onSelect(x)}>{x.id}</button> <button type="button" aria-label={'Remove watch '+x.id} onClick={()=>save(items.filter(w=>w.id!==x.id))}>Remove</button></p>)}
    <p role="status">{status}</p>
  </details>;
}
export function EodResearchActions({listing,onAdjusted}){
  const [actions,setActions]=useState(()=>read(storage).filter(a=>a.identity===listing.id)),[form,setForm]=useState({type:'',date:'',numerator:'',denominator:'',reference:''}),[status,setStatus]=useState(''),[adjusted,setAdjusted]=useState(false);
  const field=(key,label,type='text')=><label>{label}<input aria-label={label} type={type} value={form[key]} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/></label>;
  function save(next){
    try{const bars=adjustResearchHistory(listing,next);localStorage.setItem(storage,JSON.stringify([...read(storage).filter(a=>a.identity!==listing.id),...next]));setActions(next);if(adjusted){onAdjusted(next.length?bars:null);if(!next.length)setAdjusted(false);}setStatus('Source references and ratios saved locally.');}
    catch(e){setStatus(e.message);}
  }
  return <details><summary>Share-action adjustment ({actions.length})</summary>
    <p>Raw reports remain unchanged. Add only verified split/bonus ratios from source documents; adjusted OHLC and share-equivalent volume are analytical, not original trades. Report previous close stays raw. No dividend or automatic action inference.</p>
    <div className="market-data-controls"><label>Research action<select aria-label="Research action" value={form.type} onChange={e=>setForm(f=>({...f,type:e.target.value}))}><option value="">Choose</option><option value="BONUS">Bonus additional : existing</option><option value="SPLIT">Split new : old</option></select></label>{field('date','Action effective date','date')}{field('numerator','Action ratio numerator','number')}{field('denominator','Action ratio denominator','number')}{field('reference','Action source reference')}</div>
    <button type="button" onClick={()=>{try{save([...actions,normalizeResearchAction({...form,identity:listing.id},listing)]);}catch(e){setStatus(e.message);}}}>Save research action</button>
    {actions.map(a=><p key={a.date}>{a.date} · {a.type} {a.numerator}:{a.denominator} · {a.reference} <button type="button" onClick={()=>save(actions.filter(x=>x.date!==a.date))}>Remove action</button></p>)}
    <label>Research price basis<select aria-label="Research price basis" value={adjusted?'adjusted':'raw'} onChange={e=>{try{const use=e.target.value==='adjusted';onAdjusted(use?adjustResearchHistory(listing,actions):null);setAdjusted(use);}catch(error){setStatus(error.message);}}}><option value="raw">Raw report</option><option value="adjusted" disabled={!actions.length}>Share-action adjusted</option></select></label>
    <p role="status">{status}</p>
  </details>;
}
