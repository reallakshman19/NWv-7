import {listingFromCatalogue,exactListingIdentity} from './listingIdentity.js';
import React,{useMemo,useState} from 'react';
import { useInstrumentMaster,searchInstrumentMaster } from '../catalog/catalogStore.js';
export function PortfolioInstrumentPicker({onPick,exchange,symbol}){
  const {master,loaded}=useInstrumentMaster();
  const [query,setQuery]=useState('');
  const matches=useMemo(()=>query.trim()?searchInstrumentMaster(query,{limit:12},master):[],[query,master]);
  const conflicts=useMemo(()=>new Set(master.conflicts.map(r=>r.id)),[master]);
  const byKey=useMemo(()=>{const m=new Map();for(const r of master.records){const list=m.get(r.key)??[];list.push(r);m.set(r.key,list);}return m;},[master]);
  const verified=row=>{try{return !conflicts.has(row.id)&&!!listingFromCatalogue(row)&&(byKey.get(row.key)?.length===1||exactListingIdentity(listingFromCatalogue(row)));}catch{return false;}};
  const selectedKey=exchange+':'+symbol;
  const candidates=byKey.get(selectedKey)??[];
  const chosen=candidates.length===1&&verified(candidates[0])?candidates[0]:null;
  return <div className="portfolio-form-group">
    <label className="portfolio-form-label" htmlFor="portfolio-catalogue-search">Find instrument in local catalogue</label>
    <input id="portfolio-catalogue-search" className="portfolio-input" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Company, scheme name, symbol, ISIN"/>
    {matches.map(row=><div key={row.id} className="market-data-result"><div><strong>{row.name}</strong><small>{row.id} · {row.isins.join(' / ')||'ISIN not supplied'}</small></div>
      {verified(row)?<button type="button" className="portfolio-btn portfolio-btn-secondary" onClick={()=>{onPick(row.type==='FUND'?'FUND':row.venue,row.code,listingFromCatalogue(row));setQuery('');}}>Select</button>:<small>Ambiguous or conflicting listing; import complete identity metadata.</small>}</div>)}
    {query&&!matches.length&&<small>No local matches; manual entry remains available.</small>}
    {symbol&&<small>{chosen?`Catalogue match: ${chosen.name}`:loaded?'Identity not uniquely matched in the local catalogue. Verify the exact venue and scheme/security code.':'Catalogue loading; manual entry remains available.'}</small>}
  </div>;
}
