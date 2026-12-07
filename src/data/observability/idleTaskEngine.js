// One executor for deferred diagnostic units. A unit is a small resumable
// step or a bounded noninterruptible storage transaction. No deadline bypass.
export function createIdleTaskEngine({request,clock=Date.now,withLock=async fn=>fn(),onError=()=>{},limit=32}){
 let workload={mode:'startup'},generation=0,pending=null,active=false,closed=false,serial=0,highStreak=0;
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
   try{request({id,generation});}catch(error){pending=null;for(const q of queues)while(q.length)finish(q.shift(),false,error);}
 }
 function update(value){
   const was=eligible(),prior=workload.opportunityGeneration,network=workload.networkAvailable;workload=value||{mode:'startup'};
   if(was!==eligible()||prior!==workload.opportunityGeneration||network!==workload.networkAvailable){generation++;pending=null;}
   demand();
 }
 function enqueue(step,{priority='routine',signal,network=false}={}){
   if(closed)return Promise.reject(Error('WORKER_CLOSED'));
   if(signal?.aborted)return Promise.reject(abortError());
   if(count()>=limit)return Promise.reject(Error('DIAGNOSTIC_QUEUE_FULL'));
   return new Promise((resolve,reject)=>{
     const q=queues[priority==='interactive'?0:1],task={step,q,resolve,reject,signal,network};
     task.abort=()=>{const i=q.indexOf(task);if(i>=0){q.splice(i,1);finish(task,false,abortError());}if(!count()&&!active)pending=null;};
     q.push(task);signal?.addEventListener('abort',task.abort,{once:true});demand();
   });
 }
 async function offer(grant){
   if(closed||pending!==grant?.id)return false;
   pending=null;
   if(!eligible()||grant.generation!==generation||clock()>=grant.expiresAt||active){demand();return false;}
   const index=queues[0].some(runnable)&&(!queues[1].some(runnable)||highStreak<3)?0:1;
   const offset=queues[index].findIndex(runnable),task=offset>=0?queues[index].splice(offset,1)[0]:null;if(!task){demand();return false;}
   active=true;let ran=false;
   const valid=()=>!closed&&eligible()&&generation===grant.generation&&clock()<grant.expiresAt&&!task.signal?.aborted&&runnable(task);
   try{
     await withLock(async()=>{
       if(!valid())return;
       ran=true;
       const started=clock();
       const value=await task.step({valid,signal:task.signal,budgetMs:grant.budgetMs,
         maxOperations:grant.maxOperations,networkAllowed:()=>valid()&&grant.networkAllowed&&workload.networkAvailable!==false});
       if(task.signal?.aborted)finish(task,false,abortError());
       else finish(task,true,value);
       if(index===0)highStreak++;else highStreak=0;
       return Math.max(0,clock()-started);
     });
     if(!ran){if(task.signal?.aborted)finish(task,false,abortError());else task.q.unshift(task);}
   }catch(error){finish(task,false,error);try{onError(error);}catch{/* advisory */}}
   finally{active=false;demand();}
   return ran;
 }
 function close(){closed=true;pending=null;for(const q of queues)while(q.length)finish(q.shift(),false,Error('WORKER_CLOSED'));}
 return {enqueue,offer,update,close,status:()=>({pending:count(),active,generation,awaitingGrant:pending!==null})};
}
