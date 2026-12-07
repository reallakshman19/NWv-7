// Advisory workload leases. No production operation waits for this coordinator.
// Network wait is not equivalent to CPU-heavy processing.
export const WORKLOAD_DEFAULTS=Object.freeze({
  startupMs:5000,idleConfirmationMs:2000,interactionQuietMs:1000,
  longTaskQuietMs:2000,maxLeaseMs:120000,maxLeases:256,
  busySliceMs:5,idleSliceMs:25,maxDeferralMs:30000,
});
const cpuStages=new Set(['normalization','filter','deduplication','ranking','render','storage','navigation','content-readiness','parse']);
const renderStages=new Set(['render','navigation','content-readiness']);
export function createActivityCoordinator({clock=Date.now,schedule=setTimeout,cancel=clearTimeout,policy={},explicitStartup=false}={}){
  const p={...WORKLOAD_DEFAULTS,...policy},created=clock(),leases=new Map(),listeners=new Set();
  let lastBusy=created,interactionUntil=0,longTaskUntil=0,hidden=false,timer=null,closed=false,lastSignature='',startupPending=explicitStartup,overflowHeavy=0,overflowNetwork=0;
  let idleConfirmed=!explicitStartup,needsBrowserConfirmation=explicitStartup,opportunityGeneration=0;
  function invalidate(){if(needsBrowserConfirmation){idleConfirmed=false;opportunityGeneration++;}}
  function snapshot(){
    const now=clock();
    for(const [id,v] of leases)if(v.until<=now){if(v.heavy)lastBusy=Math.max(lastBusy,v.until);leases.delete(id);}
    let heavy=overflowHeavy,network=overflowNetwork,render=0;
    for(const v of leases.values()){if(v.heavy)heavy++;else network++;if(v.render)render++;}
    const startup=explicitStartup?startupPending:now<created+p.startupMs,interacting=now<interactionUntil,blocked=now<longTaskUntil;
    const busy=startup||heavy>0||interacting||blocked;
    // Anchor idle settling to the end of a busy interval, even if no work
    // signal arrived exactly when startup/input protection expired.
    if(busy)lastBusy=now;
    else lastBusy=Math.max(lastBusy,explicitStartup?created:created+p.startupMs,interactionUntil,longTaskUntil);
    const mode=startup?'startup':busy?'busy':now-lastBusy<p.idleConfirmationMs?'settling':'idle';
    return {mode,heavy,network,render,hidden,interacting,blocked,startup,at:now,
      cpuAvailable:mode==='idle'&&!hidden&&idleConfirmed&&network===0,
      networkAvailable:mode==='idle'&&!hidden&&idleConfirmed&&network===0,
      idleConfirmed,opportunityGeneration};
  }
  function arm(s){
    if(timer!==null){cancel(timer);timer=null;}
    if(closed||!listeners.size)return;
    const now=clock(),deadlines=[...(explicitStartup?[]:[created+p.startupMs]),interactionUntil,longTaskUntil];
    for(const v of leases.values())deadlines.push(v.until);
    if(s.mode==='settling')deadlines.push(lastBusy+p.idleConfirmationMs);
    
    const next=Math.min(...deadlines.filter(t=>t>now));
    if(Number.isFinite(next))timer=schedule(()=>{timer=null;publish();},Math.max(1,next-now));
  }
  function publish(){
    if(closed||!listeners.size)return;
    const s=snapshot(),sig=[s.mode,s.heavy,s.network,s.render,s.hidden,s.interacting,s.blocked,s.idleConfirmed,s.opportunityGeneration].join('|');
    if(sig!==lastSignature){lastSignature=sig;for(const f of listeners){try{f(s);}catch{/* advisory */}}}
    arm(s);
  }
  function begin(id,stage){
    if(closed)return()=>{};
    const heavy=cpuStages.has(stage),render=renderStages.has(stage);
    // Identity belongs to this invocation, not a caller-supplied label.
    // Explicit production ownership is released in finally/unmount, never
    // silently expired while a real operation is still running.
    const token={id},entry={heavy,render,until:explicitStartup?Infinity:clock()+p.maxLeaseMs};
    if(leases.size>=p.maxLeases){
      if(heavy)overflowHeavy++;else overflowNetwork++;
      if(heavy){lastBusy=clock();invalidate();}
      publish();let done=false;
      return()=>{if(done)return;done=true;if(heavy){overflowHeavy--;lastBusy=clock();invalidate();}else overflowNetwork--;publish();};
    }
    leases.set(token,entry);
    if(heavy){lastBusy=clock();invalidate();}
    publish();let done=false;
    return()=>{if(done)return;done=true;if(leases.delete(token)){if(heavy){lastBusy=clock();invalidate();}publish();}};
  }
  function interaction(){const now=clock();if(now+p.interactionQuietMs-interactionUntil<250)return;interactionUntil=now+p.interactionQuietMs;lastBusy=now;invalidate();publish();}
  function longTask(){longTaskUntil=clock()+p.longTaskQuietMs;lastBusy=clock();invalidate();publish();}
  function setHidden(value){if(hidden===!!value)return;hidden=!!value;lastBusy=clock();invalidate();publish();}
  function markStartupSettled(){if(!startupPending)return;startupPending=false;lastBusy=clock();invalidate();publish();}
  function confirmIdle(generation){const s=snapshot();if(generation!==opportunityGeneration||s.mode!=='idle'||s.hidden)return false;idleConfirmed=true;publish();return true;}
  function requireBrowserConfirmation(value){needsBrowserConfirmation=!!value;idleConfirmed=!value;opportunityGeneration++;publish();}
  function subscribe(f){listeners.add(f);lastSignature='';publish();return()=>{listeners.delete(f);if(!listeners.size&&timer!==null){cancel(timer);timer=null;}};}
  function close(){closed=true;if(timer!==null)cancel(timer);leases.clear();listeners.clear();}
  return {begin,interaction,longTask,setHidden,markStartupSettled,confirmIdle,requireBrowserConfirmation,snapshot,subscribe,close};
}
// Passive browser signals, installed only after the first diagnostic dispatch.
// Browser idle callback is an opportunity signal, not a CPU reservation.
export function attachBrowserActivity(coordinator,{doc=globalThis.document,win=globalThis.window,Observer=globalThis.PerformanceObserver}={}){
  if(!doc||!win)return()=>{};
  const interaction=()=>coordinator.interaction(),visibility=()=>coordinator.setHidden(doc.hidden);
  const events=['pointerdown','keydown','wheel','touchmove','scroll','hashchange','popstate'];
  for(const name of events)win.addEventListener(name,interaction,{passive:true,capture:true});
  doc.addEventListener('visibilitychange',visibility);visibility();
  const browserIdle=typeof win.requestIdleCallback==='function'&&typeof win.cancelIdleCallback==='function';
  coordinator.requireBrowserConfirmation(true);
  let pending=null,pendingGeneration=null,disposed=false;
  function cancelPending(){if(pending!==null){if(browserIdle)win.cancelIdleCallback(pending);else win.clearTimeout(pending);}pending=null;pendingGeneration=null;}
  const unsubscribe=coordinator.subscribe(s=>{
    if(disposed||s.mode!=='idle'||s.hidden||s.idleConfirmed){cancelPending();return;}
    if(pending!==null&&pendingGeneration===s.opportunityGeneration)return;
    cancelPending();const generation=s.opportunityGeneration;pendingGeneration=generation;
    const confirm=deadline=>{if(disposed||pendingGeneration!==generation)return;pending=null;pendingGeneration=null;
      if(browserIdle&&deadline.timeRemaining()<2){const current=coordinator.snapshot();if(current.mode==='idle'&&!current.hidden&&current.opportunityGeneration===generation){pendingGeneration=generation;pending=win.requestIdleCallback(confirm);}return;}
      coordinator.confirmIdle(generation);
    };
    pending=browserIdle?win.requestIdleCallback(confirm):win.setTimeout(()=>confirm(null),100);
  });
  let observer;
  try{if(Observer?.supportedEntryTypes?.includes('longtask')){observer=new Observer(list=>{if(list.getEntries().length)coordinator.longTask();});observer.observe({entryTypes:['longtask']});}}catch{/* unsupported */}
  return()=>{disposed=true;cancelPending();unsubscribe();for(const name of events)win.removeEventListener(name,interaction,true);doc.removeEventListener('visibilitychange',visibility);observer?.disconnect();};
}
