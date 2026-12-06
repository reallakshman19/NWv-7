// Advisory workload leases. No production operation waits for this coordinator.
// Network wait is not equivalent to CPU-heavy processing.
export const WORKLOAD_DEFAULTS=Object.freeze({
  startupMs:5000,idleConfirmationMs:2000,interactionQuietMs:1000,
  longTaskQuietMs:2000,maxLeaseMs:120000,maxLeases:256,
  busySliceMs:5,idleSliceMs:25,maxDeferralMs:30000,
});
const cpuStages=new Set(['normalization','filter','deduplication','ranking','render']);
export function createActivityCoordinator({clock=Date.now,schedule=setTimeout,cancel=clearTimeout,policy={}}={}){
  const p={...WORKLOAD_DEFAULTS,...policy},created=clock(),leases=new Map(),listeners=new Set();
  let lastBusy=created,interactionUntil=0,longTaskUntil=0,hidden=false,timer=null,closed=false,lastSignature='';
  function snapshot(){
    const now=clock();
    for(const [id,v] of leases)if(v.until<=now){if(v.heavy)lastBusy=Math.max(lastBusy,v.until);leases.delete(id);}
    let heavy=0,network=0;
    for(const v of leases.values())if(v.heavy)heavy++;else network++;
    const startup=now<created+p.startupMs,interacting=now<interactionUntil,blocked=now<longTaskUntil;
    const busy=startup||heavy>0||interacting||blocked;
    // Anchor idle settling to the end of a busy interval, even if no work
    // signal arrived exactly when startup/input protection expired.
    if(busy)lastBusy=now;
    else lastBusy=Math.max(lastBusy,created+p.startupMs,interactionUntil,longTaskUntil);
    const mode=startup?'startup':busy?'busy':now-lastBusy<p.idleConfirmationMs?'settling':'idle';
    return {mode,heavy,network,hidden,interacting,blocked,startup,at:now};
  }
  function arm(s){
    if(timer!==null){cancel(timer);timer=null;}
    if(closed||!listeners.size)return;
    const now=clock(),deadlines=[created+p.startupMs,interactionUntil,longTaskUntil];
    for(const v of leases.values())deadlines.push(v.until);
    if(s.mode==='settling')deadlines.push(lastBusy+p.idleConfirmationMs);
    if(s.mode==='busy'&&!s.heavy&&!s.interacting&&!s.blocked)deadlines.push(now+p.idleConfirmationMs);
    const next=Math.min(...deadlines.filter(t=>t>now));
    if(Number.isFinite(next))timer=schedule(()=>{timer=null;publish();},Math.max(1,next-now));
  }
  function publish(){
    if(closed||!listeners.size)return;
    const s=snapshot(),sig=[s.mode,s.heavy,s.network,s.hidden,s.interacting,s.blocked].join('|');
    if(sig!==lastSignature){lastSignature=sig;for(const f of listeners){try{f(s);}catch{/* advisory */}}}
    arm(s);
  }
  function begin(id,stage){
    if(closed||leases.has(id))return()=>{};
    if(leases.size>=p.maxLeases){for(const [key,v] of leases)if(v.until<=clock())leases.delete(key);}
    if(leases.size>=p.maxLeases)return()=>{};
    const heavy=cpuStages.has(stage);
    leases.set(id,{heavy,until:clock()+p.maxLeaseMs});
    if(heavy)lastBusy=clock();
    publish();
    let done=false;
    return()=>{if(done)return;done=true;if(leases.delete(id)){if(heavy)lastBusy=clock();publish();}};
  }
  function interaction(){const now=clock();if(now+ p.interactionQuietMs-interactionUntil<250)return;interactionUntil=now+p.interactionQuietMs;lastBusy=now;publish();}
  function longTask(){longTaskUntil=clock()+p.longTaskQuietMs;lastBusy=clock();publish();}
  function setHidden(value){hidden=!!value;publish();}
  function subscribe(f){listeners.add(f);lastSignature='';publish();return()=>{listeners.delete(f);if(!listeners.size&&timer!==null){cancel(timer);timer=null;}};}
  function close(){closed=true;if(timer!==null)cancel(timer);leases.clear();listeners.clear();}
  return {begin,interaction,longTask,setHidden,snapshot,subscribe,close};
}
// Passive browser signals, installed only after the first diagnostic dispatch.
// No requestIdleCallback or background execution guarantee is assumed.
export function attachBrowserActivity(coordinator,{doc=globalThis.document,win=globalThis.window,Observer=globalThis.PerformanceObserver}={}){
  if(!doc||!win)return()=>{};
  const interaction=()=>coordinator.interaction(),visibility=()=>coordinator.setHidden(doc.hidden);
  const events=['pointerdown','keydown','wheel','touchmove','scroll'];
  for(const name of events)win.addEventListener(name,interaction,{passive:true,capture:true});
  doc.addEventListener('visibilitychange',visibility);visibility();
  let observer;
  try{if(Observer?.supportedEntryTypes?.includes('longtask')){observer=new Observer(list=>{if(list.getEntries().length)coordinator.longTask();});observer.observe({entryTypes:['longtask']});}}catch{/* unsupported */}
  return()=>{for(const name of events)win.removeEventListener(name,interaction,true);doc.removeEventListener('visibilitychange',visibility);observer?.disconnect();};
}
