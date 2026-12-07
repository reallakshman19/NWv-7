// One executor for deferred diagnostic units. A unit is a small resumable
// step or a bounded noninterruptible storage transaction. No deadline bypass.
export function createIdleTaskEngine({request,withdraw=()=>{},clock=Date.now,monotonic=()=>globalThis.performance?.now?.()??clock(),withLock=async fn=>fn(),onError=()=>{},limit=32}){
 let workload={mode:'startup'},generation=0,pending=null,active=false,closed=false,serial=0,highStreak=0,feedback=null;
 const metrics={units:0,syncUnits:0,syncWallMs:0,overruns:0,lockMisses:0,revoked:0};
 const queues=[[],[]]; // interactive, routine; bounded weighted fairness
 const eligible=()=>workload.mode==='idle'&&!workload.hidden&&workload.cpuAvailable!==false;
 const count=()=>queues[0].length+queues[1].length;
 const runnable=task=>!task.network||workload.networkAvailable!==false;
 const available=()=>queues.some(q=>q.some(runnable));
 function abortError(){return new Error('HISTORY_CANCELLED');}
 function finish(task,ok,value){task.signal?.removeEventListener('abort',task.abort);ok?task.resolve(value):task.reject(value);}
 function demand(){
   if(closed||active||pending!==null||!eligible()||!available())return;
   const id=++serial;pending=id;
   try{request({id,generation,...(feedback?{feedback}:{})});feedback=null;}catch(error){pending=null;for(const q of queues)while(q.length)finish(q.shift(),false,error);}
 }
 function update(value){
   const was=eligible(),prior=workload.opportunityGeneration,network=workload.networkAvailable;workload=value||{mode:'startup'};
   if(was!==eligible()||prior!==workload.opportunityGeneration||network!==workload.networkAvailable){if(pending!==null){withdraw({id:pending,generation});metrics.revoked++;}generation++;pending=null;}
   demand();
 }
 function enqueue(step,{priority='routine',signal,network=false}={}){
   if(closed)return Promise.reject(Error('WORKER_CLOSED'));
   if(signal?.aborted)return Promise.reject(abortError());
   if(count()>=limit)return Promise.reject(Error('DIAGNOSTIC_QUEUE_FULL'));
   return new Promise((resolve,reject)=>{
     const q=queues[priority==='interactive'?0:1],task={step,q,resolve,reject,signal,network};
     task.abort=()=>{const i=q.indexOf(task);if(i>=0){q.splice(i,1);finish(task,false,abortError());}if(!count()&&!active&&pending!==null){withdraw({id:pending,generation});pending=null;}};
     q.push(task);signal?.addEventListener('abort',task.abort,{once:true});demand();
   });
 }
 async function offer(grant){
   if(closed||pending!==grant?.id)return false;
   pending=null;
   if(!eligible()||grant.generation!==generation||clock()>=grant.expiresAt||active){demand();return false;}
   const index=queues[0].some(runnable)&&(!queues[1].some(runnable)||highStreak<3)?0:1;
   const offset=queues[index].findIndex(runnable),task=offset>=0?queues[index].splice(offset,1)[0]:null;if(!task){demand();return false;}
   active=true;let ran=false,lockEntered=false;
   const valid=()=>!closed&&eligible()&&generation===grant.generation&&clock()<grant.expiresAt&&!task.signal?.aborted&&runnable(task);
   try{
     await withLock(async()=>{
       lockEntered=true;if(!valid())return;
       ran=true;
       const started=monotonic(),budgetMs=Number.isFinite(grant.budgetMs)?Math.max(1,grant.budgetMs):1;
       const raw=task.step({valid,signal:task.signal,budgetMs,
         shouldYield:()=>!valid()||monotonic()-started>=budgetMs,
         maxOperations:grant.maxOperations,networkAllowed:()=>valid()&&grant.networkAllowed&&workload.networkAvailable!==false});
       const sync=!raw||typeof raw.then!=='function',elapsedMs=Math.max(0,monotonic()-started);
       metrics.units++;if(sync){metrics.syncUnits++;metrics.syncWallMs+=elapsedMs;if(elapsedMs>budgetMs+1)metrics.overruns++;}
       feedback={id:grant.id,sync,elapsedMs,budgetMs};
       const value=await raw;
       if(task.signal?.aborted)finish(task,false,abortError());
       else finish(task,true,value);
       if(index===0)highStreak++;else highStreak=0;
       return Math.max(0,monotonic()-started);
     });
     if(!ran){if(!lockEntered){metrics.lockMisses++;feedback={id:grant.id,lockMiss:true};}if(task.signal?.aborted)finish(task,false,abortError());else task.q.unshift(task);}
   }catch(error){finish(task,false,error);try{onError(error);}catch{/* advisory */}}
   finally{active=false;demand();}
   return ran;
 }
 function close(){closed=true;if(pending!==null)withdraw({id:pending,generation});pending=null;for(const q of queues)while(q.length)finish(q.shift(),false,Error('WORKER_CLOSED'));}
 return {enqueue,offer,update,close,status:()=>({pending:count(),active,generation,awaitingGrant:pending!==null,...metrics})};
}
