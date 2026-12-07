import {runCooperatively} from './cooperativeProcessing.js';
export function processHomeArticles({makeWorker,steps,input,signal,timeoutMs=12000,onFallback=()=>{}}){
  return new Promise((resolve,reject)=>{
    let worker,timer,settled=false,fallback=false;
    const cleanup=()=>{clearTimeout(timer);worker?.terminate();worker=null;signal?.removeEventListener('abort',abort);};
    const finish=(fn,value)=>{if(settled)return;settled=true;cleanup();fn(value);};
    const abort=()=>finish(reject,new DOMException('Processing cancelled','AbortError'));
    const recover=()=>{
      if(settled||fallback)return;
      fallback=true;clearTimeout(timer);worker?.terminate();worker=null;
      if(signal?.aborted){abort();return;}
      onFallback();
      try{runCooperatively(steps(input.rows,input.preferences,input.now),{signal}).then(value=>finish(resolve,value),error=>finish(reject,error));}
      catch(error){finish(reject,error);}
    };
    if(signal?.aborted){abort();return;}
    signal?.addEventListener('abort',abort,{once:true});
    try{
      worker=makeWorker();
      worker.onmessage=({data})=>{if(data?.id!==input.id||fallback||settled)return;if(data.error||!Object.hasOwn(data,'value'))recover();else finish(resolve,data.value);};
      worker.onerror=recover;worker.onmessageerror=recover;
      timer=setTimeout(recover,timeoutMs);
      worker.postMessage(input);
    }catch{recover();}
  });
}
