import React,{useMemo,useState} from 'react';
import {mappingRows,mappedPortfolioCsv} from './portfolioImportMapping.js';
const fields={type:'Trade side',symbol:'Instrument symbol / code',date:'Trade date column',quantity:'Quantity column',price:'Price column',exchange:'Exchange column',fee:'Fees column',sequenceIndex:'Same-day order column',id:'Unique trade ID column'};
export default function CsvMappingPanel({content,onApply}){
  const [prepared,setPrepared]=useState('');
  return <><MappingContent key={content} content={content} onApply={csv=>{setPrepared(csv);onApply(csv);}}/>
    {prepared&&prepared===content&&<p role="status">Mapped data prepared; review the CSV and choose Execute Import.</p>}</>;
}
function MappingContent({content,onApply}){
  const [open,setOpen]=useState(false),[config,setConfig]=useState({}),[preview,setPreview]=useState(null),[message,setMessage]=useState('');
  const source=useMemo(()=>{try{return mappingRows(content);}catch(e){return {error:e.message};}},[content]);
  function change(k,v){setConfig(p=>({...p,[k]:v}));setPreview(null);setMessage('');}
  const choice=(k,label,options)=><label>{label}<select className="portfolio-input" aria-label={label} value={config[k]??''} onChange={e=>change(k,e.target.value)}><option value="">Choose / unmapped</option>{options.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>;
  return <div><details open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Map columns from another CSV format</summary>{open&&(source.error?<p>{source.error}</p>:<>
    <p>Choose mappings explicitly. Unmapped order uses file order (review same-day trades). Unmapped fees require your confirmation; no trade IDs means repeat append can duplicate.</p>
    <div className="market-data-controls">{Object.entries(fields).map(([k,label])=><React.Fragment key={k}>{choice(k,label,source.headers.map((h,i)=>[String(i),h]))}</React.Fragment>)}
    {choice('fixedExchange','Exchange if no column',[['NSE','NSE'],['BSE','BSE'],['FUND','AMFI / FUND']])}
    {choice('feePolicy','Fees if no column',[['UNKNOWN','Fees unknown; keep incomplete'],['CONFIRMED_ZERO','Confirm zero fees for these records']])}
    {choice('dateFormat','Source date format',[['ISO','YYYY-MM-DD'],['DMY','DD-MM-YYYY'],['DMY_SLASH','DD/MM/YYYY'],['DMY_MON','DD-MMM-YYYY']])}
    {choice('sideFormat','Trade side format',[['WORDS','BUY / SELL'],['BS','B / S']])}</div>
    <button type="button" className="portfolio-btn" onClick={()=>{try{setPreview(mappedPortfolioCsv(content,config));setMessage('');}catch(e){setPreview(null);setMessage(e.message);}}}>Preview mapped CSV</button>
    {message&&<p role="alert">{message}</p>}
    {preview&&<><p role="status">{preview.valid}/{preview.received} valid rows · {preview.errors.length} rejected · {preview.hasIds?'IDs supplied':'No stable IDs'}{preview.orderedByRows?' · file order used':''}</p>
      {preview.errors.slice(0,20).map(e=><p key={e}>{e}</p>)}
      <button type="button" className="portfolio-btn" disabled={!!preview.errors.length||!preview.valid} onClick={()=>{onApply(preview.csv);setPreview(null);setOpen(false);}}>Use mapped CSV</button></>}
  </>)}</details></div>;
}
