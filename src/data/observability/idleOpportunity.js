import {createAdaptiveBudget} from './smartWorkerPolicy.js';
// Main thread only brokers browser opportunities; it never executes a task.
// An opportunity is demand-driven, expiring and limited to one worker unit.
export function createIdleOpportunityBroker({send,clock=Date.now,win=globalThis.window,mobile=false,profile='balanced',overrides={},revision=0}={}){
 let request=null,workload={mode:'startup'},timer=null,callback=null,closed=false,epoch=0,nextAt=0;
 const ric=typeof win?.requestIdleCallback==='function'&&typeof win?.cancelIdleCallback==='function';
 const eligible=()=>workload.mode==='idle'&&!workload.hidden&&workload.cpuAvailable!==false;
 const adaptive=createAdaptiveBudget({mobile,profile,overrides,revision});
 function clear(){if(timer!==null)win.clearTimeout(timer);if(callback!==null){if(ric)win.cancelIdleCallback(callback);else win.clearTimeout(callback);}timer=null;callback=null;epoch++;}
 function arm(){
   if(closed||!request||!eligible()||timer!==null||callback!==null||!win)return;
   const token=epoch,delay=Math.max(0,nextAt-clock());
   timer=win.setTimeout(()=>{if(token!==epoch)return;timer=null;if(!request||!eligible())return;
     const confirm=deadline=>{
       if(token!==epoch)return;callback=null;if(!request||!eligible())return;
       const available=ric?deadline.timeRemaining():1;
       const slice=adaptive.grant(available,ric);
       if(!slice){nextAt=clock()+adaptive.cooldown();arm();return;}
       const current=request;request=null;nextAt=clock()+adaptive.cooldown();
       send({type:'idle-grant',id:current.id,generation:current.generation,expiresAt:clock()+250,
         ...slice,networkAllowed:workload.networkAvailable!==false});
     };
     callback=ric?win.requestIdleCallback(confirm):win.setTimeout(()=>confirm(null),100);
   },delay);
 }
 function demand(value){if(closed||!Number.isSafeInteger(value?.id)||!Number.isSafeInteger(value?.generation))return;const before=adaptive.cooldown();adaptive.feedback(value.feedback);clear();request=value;if(adaptive.cooldown()>before||value.feedback?.lockMiss)nextAt=Math.max(nextAt,clock()+adaptive.cooldown());arm();}
 function update(value){const was=eligible(),old=workload.opportunityGeneration,network=workload.networkAvailable,blocked=workload.blocked;workload=value;if((was&&!eligible())||(!blocked&&value.blocked)){adaptive.pressure();nextAt=Math.max(nextAt,clock()+adaptive.cooldown());}if(was!==eligible()||old!==value.opportunityGeneration||network!==value.networkAvailable){clear();request=null;}arm();}
 function close(){closed=true;clear();request=null;}
 function withdraw(value){if(request?.id===value.id&&request?.generation===value.generation){clear();request=null;}}
 function setProfile(value){if(adaptive.setProfile(value)){nextAt=Math.max(nextAt,clock()+adaptive.cooldown());clear();arm();}}
 function configure(profile,overrides,revision){if(adaptive.configure(profile,overrides,revision)){nextAt=Math.max(nextAt,clock()+adaptive.cooldown());clear();arm();}}
 return {demand,update,withdraw,setProfile,configure,status:()=>({...adaptive.snapshot(),pending:!!request,browserIdle:ric}),close};
}
