// Run the same production iterator when a worker is unavailable. Yield between bounded pieces.
export function runCooperatively(iterator,{signal,budgetMs=6,schedule=fn=>setTimeout(fn,0),clock=()=>performance.now()}={}){
  return new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(fn,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);fn(value);};
    const abort=()=>{if(settled)return;try{iterator.return?.();}catch{/* cleanup advisory */}finish(reject,new DOMException('Processing cancelled','AbortError'));};
    if(signal?.aborted){abort();return;}
    signal?.addEventListener('abort',abort,{once:true});
    const slice=()=>{
      if(settled)return;
      if(signal?.aborted){abort();return;}
      try{
        const start=clock();let step,iterations=0;
        do{step=iterator.next();iterations++;if(step.done){finish(resolve,step.value);return;}}
        while(iterations<128&&clock()-start<budgetMs);
        schedule(slice);
      }catch(error){finish(reject,error);}
    };
    try{schedule(slice);}catch(error){finish(reject,error);}
  });
}
export function drainSteps(iterator){let step;do{step=iterator.next();}while(!step.done);return step.value;}
