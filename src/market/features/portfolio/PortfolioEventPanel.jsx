import {parsePortfolioPositionKey,positionKeyLabel} from './listingIdentity.js';
import React,{useEffect,useMemo,useState} from 'react';
import {validDay} from '../history/historyQuality.js';
import {LocalAccountValuation} from './LocalAccountValuation.jsx';
import {EVENT_TYPES,replayAccountEvents} from './portfolioEvents.js';
import {isInrCurrency} from './portfolioAccounting.js';
import {readEvents,saveEvents,removeEvent} from './portfolioEventStore.js';
const options={DEPOSIT:'Deposit / opening funding',WITHDRAWAL:'Withdrawal',DIVIDEND:'Dividend cash received',FEE:'Standalone fee',SPLIT:'Split (new : old units)',BONUS:'Bonus (additional : existing units)'};
const initial=()=>({type:'',date:'',sequenceIndex:'',instrumentKey:'',amount:'',numerator:'',denominator:'',reference:''});
export function PortfolioEventPanel(props){
  const [open,setOpen]=useState(false);
  if(props.expanded)return <section className="portfolio-allocation-card"><h3>Account including cash and share events</h3><Content key={props.portfolio.id} {...props}/></section>;
  return <details className="portfolio-allocation-card" onToggle={e=>setOpen(e.currentTarget.open)}><summary>Cash account &amp; corporate actions</summary>{open&&<Content key={props.portfolio.id} {...props}/>}</details>;
}
function Content({portfolio,marks,asOf,formatCurrency,onMark}){
  const [form,setForm]=useState(initial),[events,setEvents]=useState([]),[date,setDate]=useState(asOf),[status,setStatus]=useState('Loading events…'),[busy,setBusy]=useState(true),[loaded,setLoaded]=useState(false);
  useEffect(()=>{let alive=true;readEvents(portfolio.id).then(rows=>{if(alive){setEvents(rows);setLoaded(true);setStatus('');}}).catch(e=>alive&&setStatus(e.message)).finally(()=>alive&&setBusy(false));return()=>{alive=false;};},[portfolio.id]);
  const result=useMemo(()=>validDay(date)&&date<=asOf?replayAccountEvents(portfolio.transactions,events,marks??portfolio.manualPriceMarks,date):null,[portfolio,marks,events,date,asOf]);
  const ratio=['SPLIT','BONUS'].includes(form.type),instrument=ratio||form.type==='DIVIDEND';
  const field=(name,label,type='text')=><label>{label}<input className="portfolio-input" aria-label={label} type={type} value={form[name]} onChange={e=>setForm(p=>({...p,[name]:e.target.value}))}/></label>;
  async function run(action){setBusy(true);try{const message=await action();setEvents(await readEvents(portfolio.id));setStatus(message);}catch(e){setStatus(e.message);}finally{setBusy(false);}}
  function download(){const blob=new Blob([JSON.stringify({format:'market-portfolio-events-v1',events},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='market-portfolio-events.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return <section aria-label="Account event ledger">
    <p>Separate analytical cash account, INR. Record actual credited dividends and effective share changes; declarations alone do not establish a payment. Account includes cash, FIFO lot relief and explicit share actions. A split adjusts existing lot quantities; a no-cash bonus adds a zero-consideration lot on its effective date (analytical, not tax basis). Trade-only views exclude these events. Use complete account backup to save all records together; replacing the trade ledger retains these events, so reconcile them.</p>
    <div className="market-data-controls">
      <label>Account event<select className="portfolio-input" aria-label="Account event" value={form.type} onChange={e=>setForm(p=>({...p,type:e.target.value}))}><option value="">Choose event</option>{EVENT_TYPES.map(t=><option key={t} value={t}>{options[t]}</option>)}</select></label>
      {field('date','Event date','date')}{field('sequenceIndex','Event sequence','number')}
      {instrument&&<><label>Recorded exact holding<select aria-label="Event exact holding" value={result?.positions.some(p=>p.key===form.instrumentKey)?form.instrumentKey:''} onChange={e=>setForm(p=>({...p,instrumentKey:e.target.value}))}><option value="">Choose holding or enter base key</option>{(result?.positions??[]).filter(p=>p.units>0).map(p=><option value={p.key} key={p.key}>{positionKeyLabel(p.key)}</option>)}</select></label>{field('instrumentKey','Event instrument key')}</>}
      {ratio?<>{field('numerator','Ratio numerator','number')}{field('denominator','Ratio denominator','number')}</>:form.type&&field('amount','Cash amount INR','number')}
      {field('reference','Document / statement reference')}
    </div>
    <button className="portfolio-btn portfolio-btn-primary" disabled={busy||!loaded||!form.type} onClick={()=>run(async()=>{const r=await saveEvents(portfolio.id,[{...form,id:crypto.randomUUID()}]);setForm(initial());return 'Saved '+r.added+' account event';})}>Save account event</button>
    <button className="portfolio-btn portfolio-btn-secondary" disabled={!loaded||busy} onClick={download}>Export event backup</button>
    <label>Restore event backup<input type="file" aria-label="Restore event backup" accept=".json,application/json" disabled={!loaded||busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)run(async()=>{const data=JSON.parse(await f.text());if(data?.format!=='market-portfolio-events-v1')throw new Error('Invalid event backup format');if(!isInrCurrency(data.currency))throw new Error('Event backups support INR only');const r=await saveEvents(portfolio.id,data.events);return 'Added '+r.added+' · duplicates '+r.skipped+' · retained conflicts '+r.conflicts;});}}/></label>
    <p role="status">{status}</p>
    <div className="portfolio-table-container"><table className="portfolio-table" aria-label="Account events"><thead><tr><th>Date / sequence</th><th>Event</th><th>Instrument / value</th><th>Reference</th><th>Action</th></tr></thead><tbody>{events.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.sequenceIndex-b.sequenceIndex).map(e=><tr key={e.id}><td>{e.date} / {e.sequenceIndex}</td><td>{options[e.type]}</td><td>{positionKeyLabel(e.instrumentKey)} {e.amount===null?e.numerator+':'+e.denominator:formatCurrency(e.amount)}</td><td>{e.reference||'Not recorded'}</td><td><button disabled={busy} className="portfolio-btn" onClick={()=>{if(window.confirm('Delete this account event?'))run(async()=>{await removeEvent(portfolio.id,e.id);return 'Event deleted';});}}>Delete</button></td></tr>)}</tbody></table></div>
    <label>Account valuation date<input className="portfolio-input" type="date" aria-label="Account valuation date" max={asOf} value={date} onChange={e=>setDate(e.target.value)}/></label>
    {loaded&&!result&&<p role="status">Choose a valid account valuation date no later than the market day.</p>}
    {loaded&&result&&<><p>Recorded cash movements: {formatCurrency(result.cash)} · dividends {formatCurrency(result.dividends)} · standalone expense {formatCurrency(result.expenses)} · FIFO realized {formatCurrency(result.realized)} · dated unrealized {formatCurrency(result.unrealized)}</p>
    <p><strong>Account value: {result.total===null?'Unavailable (reconcile account / marks)':formatCurrency(result.total)}</strong> · Account XIRR: {result.xirr?result.xirr.ratePercent.toFixed(2)+'%':'Unavailable'}</p>
    {result.xirrReason&&<p>{result.xirrReason}</p>}{result.warnings.map(w=><p key={w} role="note">{w}</p>)}
    <div className="portfolio-table-container"><table className="portfolio-table" aria-label="Event-aware holdings"><thead><tr><th>Instrument</th><th>Units</th><th>FIFO remaining basis</th><th>Same-date value</th><th>Dated unrealized</th>{onMark&&<th>Action</th>}</tr></thead><tbody>{result.positions.map(p=><tr key={p.key}><td>{positionKeyLabel(p.key)}</td><td>{p.units}</td><td>{formatCurrency(p.basis)}</td><td>{p.value===null?'Mark required':formatCurrency(p.value)}</td><td>{formatCurrency(p.unrealized)}</td>{onMark&&<td>{p.units>0&&<button type="button" className="portfolio-btn portfolio-btn-secondary" onClick={()=>onMark(p.key)}>Mark price</button>}</td>}</tr>)}</tbody></table></div>
    <LocalAccountValuation portfolio={portfolio} events={events} day={date} today={asOf} requiresFundSource={result.positions.some(p=>p.units>0&&parsePortfolioPositionKey(p.key)?.parsed.type==='FUND')} formatCurrency={formatCurrency}/></>}
  </section>;
}
