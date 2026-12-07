// Explicit session opt-in, single outstanding batch, bounded backoff.
// Timer is armed only for actual unpublished work and only when idle.
export function createAutoPublication({clock=Date.now,schedule=setTimeout,cancel=clearTimeout,publish,canRun,pending,interval=()=>30000,onState=()=>{}}){
 let enabled=false,timer=null,running=false,controller=null,nextAt=0,failures=0,error=null,epoch=0;
 const state=()=>({autoEnabled:enabled,autoRunning:running,autoError:error,autoNextAt:enabled&&nextAt>clock()?nextAt:null});
 const emit=()=>onState(state());
 function clear(){if(timer!==null)cancel(timer);timer=null;}
 function wake(){
   if(!enabled||running||!canRun()||!pending()){clear();return;}
   if(timer!==null)return;
   const generation=epoch;timer=schedule(()=>{timer=null;if(generation===epoch)void run();},Math.max(0,nextAt-clock()));
 }
 async function run(){
   if(!enabled||running||!canRun()||!pending())return;
   const generation=epoch;running=true;const c=new AbortController();controller=c;emit();
   try{await publish(c.signal);if(generation===epoch){failures=0;error=null;nextAt=clock()+interval();}}
   catch(e){if(generation===epoch){if(c.signal.aborted){nextAt=clock()+1000;}else{error=/^[A-Z_]{1,64}$/.test(e?.message)?e.message:'GITHUB_UNAVAILABLE';failures++;nextAt=clock()+Math.min(300000,15000*2**Math.min(failures,4));}}}
   finally{if(controller===c)controller=null;running=false;emit();wake();}
 }
 function setEnabled(value){enabled=!!value;epoch++;clear();controller?.abort();failures=0;error=null;nextAt=clock();emit();wake();return state();}
 function workloadChanged(){if(!canRun()){clear();controller?.abort();}else wake();}
 return {state,setEnabled,wake,workloadChanged};
}
