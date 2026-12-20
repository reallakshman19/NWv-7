import React,{useEffect,useRef,useState} from 'react';
import { createReferenceSchedule } from '../../services/referenceSchedule.js';
import { refreshMarketReferences,summarizeMarketReferenceRefresh } from '../../services/marketReferenceRefresh.js';
export default function ReferenceSchedulePanel(){
  const [funds,setFunds]=useState(true),[fx,setFx]=useState(true),[interval,setInterval]=useState(30);
  const [base,setBase]=useState(15),[max,setMax]=useState(240),[threshold,setThreshold]=useState(2),[jitter,setJitter]=useState(10);
  const [snapshot,setSnapshot]=useState({running:false,families:{}}),[message,setMessage]=useState('');
  const controller=useRef(null);
  useEffect(()=>{
    const schedule=createReferenceSchedule({refresh:refreshMarketReferences,onUpdate:setSnapshot});
    controller.current=schedule;
    const wake=()=>schedule.wake();
    document.addEventListener('visibilitychange',wake);window.addEventListener('online',wake);window.addEventListener('offline',wake);
    return()=>{schedule.stop();document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake);window.removeEventListener('offline',wake);};
  },[]);
  function start(){
    try{controller.current.start({funds,fx,intervalMs:interval*60000,baseMs:base*60000,maxMs:max*60000,threshold,jitter:jitter/100,
      active:()=>!document.hidden&&navigator.onLine});setMessage('Running only while this tab is visible and online.');}
    catch(e){setMessage(e.message);}
  }
  return <details><summary>Automatic reference refresh (optional)</summary>
    <p>Browser-only, opt-in: pauses while offline or hidden and stops on leaving this workspace. No unattended market feed. Independent fund and FX failure backoff; existing qualified dated values remain retained.</p>
    <fieldset disabled={snapshot.running}><legend>Refresh settings</legend><div className="market-data-controls">
      <label><input type="checkbox" checked={funds} onChange={e=>setFunds(e.target.checked)}/> Saved NAVs</label>
      <label><input type="checkbox" checked={fx} onChange={e=>setFx(e.target.checked)}/> Currency references</label>
      {[['Interval (min)',interval,setInterval],['Backoff base (min)',base,setBase],['Maximum delay (min)',max,setMax],['Failure threshold',threshold,setThreshold],['Jitter (%)',jitter,setJitter]].map(([label,value,set])=><label key={label}>{label}<input type="number" min="1" value={value} onChange={e=>set(Number(e.target.value))}/></label>)}
    </div></fieldset>
    {snapshot.running?<button type="button" onClick={()=>{controller.current.stop();setMessage('Automatic refresh stopped; in-flight requests may finish.');}}>Stop automatic refresh</button>:<button type="button" onClick={start}>Start automatic refresh</button>}
    {message&&<p role="status">{message}</p>}
    {Object.entries(snapshot.families).filter(([key])=>key==='funds'?funds:fx).map(([key,row])=><div key={key}>
      <strong>{key==='funds'?'Fund NAV':'FX'} · {row.busy?'Checking':snapshot.running?(row.degraded?'Backoff':'Scheduled'):'Stopped'}</strong>
      <p>{row.lastResult?summarizeMarketReferenceRefresh(row.lastResult):'No completed check'} {row.error||''} · {row.failures} consecutive degraded checks. {snapshot.running&&row.nextAt?'Next eligible: '+new Date(row.nextAt).toLocaleString():''}</p>
    </div>)}
  </details>;
}
