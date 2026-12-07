// Main thread only brokers browser opportunities; it never executes a task.
// An opportunity is demand-driven, expiring and limited to one worker unit.
export function createIdleOpportunityBroker({send,clock=Date.now,win=globalThis.window,mobile=false}={}){
 let request=null,workload={mode:'startup'},timer=null,callback=null,closed=false,epoch=0,nextAt=0;
 const ric=typeof win?.requestIdleCallback==='function'&&typeof win?.cancelIdleCallback==='function';
 const eligible=()=>workload.mode==='idle'&&!workload.hidden&&workload.cpuAvailable!==false;
 const cooldown=mobile?120:60;
 function clear(){if(timer!==null)win.clearTimeout(timer);if(callback!==null){if(ric)win.cancelIdleCallback(callback);else win.clearTimeout(callback);}timer=null;callback=null;epoch++;}
 function arm(){
   if(closed||!request||!eligible()||timer!==null||callback!==null||!win)return;
   const token=epoch,delay=Math.max(0,nextAt-clock());
   timer=win.setTimeout(()=>{if(token!==epoch)return;timer=null;if(!request||!eligible())return;
     const confirm=deadline=>{
       if(token!==epoch)return;callback=null;if(!request||!eligible())return;
       const available=ric?deadline.timeRemaining():2;
       if(available<2){callback=win.requestIdleCallback(confirm);return;}
       const current=request;request=null;nextAt=clock()+cooldown;
       send({type:'idle-grant',id:current.id,generation:current.generation,expiresAt:clock()+250,
         budgetMs:Math.min(mobile?2:5,available),maxOperations:mobile?4:12,networkAllowed:workload.networkAvailable!==false});
     };
     callback=ric?win.requestIdleCallback(confirm):win.setTimeout(()=>confirm(null),100);
   },delay);
 }
 function demand(value){if(closed||!Number.isSafeInteger(value?.id)||!Number.isSafeInteger(value?.generation))return;clear();request=value;arm();}
 function update(value){const was=eligible(),old=workload.opportunityGeneration,network=workload.networkAvailable;workload=value;if(was!==eligible()||old!==value.opportunityGeneration||network!==value.networkAvailable){clear();request=null;}arm();}
 function close(){closed=true;clear();request=null;}
 return {demand,update,close};
}
