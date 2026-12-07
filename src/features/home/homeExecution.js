import {HOME_MODES,normalizeHomeMode,normalizeHomeExecution} from './homeSettings.js';

export function enabledHomeModes(active,policy,warmed=[]){
  const mode=normalizeHomeMode(active),execution=normalizeHomeExecution(policy);
  return HOME_MODES.filter(name=>name===mode||execution==='parallel'||execution==='adaptive'&&warmed.includes(name));
}

// No foreground job waits on a background job. Background admission limits
// only CPU-heavy composition, never navigation, article delivery or storage.
export function constrainedHomeDevice(nav=globalThis.navigator){
  return Boolean(nav?.connection?.saveData||(Number(nav?.hardwareConcurrency)>0&&nav.hardwareConcurrency<=4)||(Number(nav?.deviceMemory)>0&&nav.deviceMemory<=4));
}
export function createHomeScheduler({constrained=()=>constrainedHomeDevice()}={}){
  const queued=[],running=new Set();
  const abortError=()=>new DOMException('Home composition superseded','AbortError');
  function pump(){
    for(;;){
      let index=queued.findIndex(job=>job.foreground);
      if(index<0){
        const background=[...running].filter(job=>!job.foreground).length;
        index=queued.findIndex(job=>background<(job.policy==='parallel'&&!constrained()?2:1));
      }
      if(index<0)return;
      const job=queued.splice(index,1)[0];
      job.signal?.removeEventListener('abort',job.cancel);
      if(job.signal?.aborted){job.reject(abortError());continue;}
      running.add(job);
      Promise.resolve().then(()=>{job.signal?.throwIfAborted();return job.run();})
        .then(job.resolve,job.reject).finally(()=>{running.delete(job);pump();});
    }
  }
  function schedule({mode,foreground=true,policy='adaptive',signal,run}){
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(abortError());return;}
      const job={mode,foreground,policy,signal,run,resolve,reject};
      job.cancel=()=>{const index=queued.indexOf(job);if(index>=0){queued.splice(index,1);signal?.removeEventListener('abort',job.cancel);reject(abortError());pump();}};
      queued.push(job);signal?.addEventListener('abort',job.cancel,{once:true});pump();
    });
  }
  function setPriorities(priorities){
    // Apply the complete route transition before admitting any queued work.
    for(const job of [...queued,...running]){
      const priority=priorities[job.mode];
      if(priority){job.foreground=priority.foreground;job.policy=priority.policy;}
    }
    pump();
  }
  function setPriority(mode,foreground,policy){setPriorities({[mode]:{foreground,policy}});}
  return {schedule,setPriority,setPriorities};
}
export const homeScheduler=createHomeScheduler();
let execution={active:'classic',policy:'on-demand',home:false};
export function setHomeExecution(active,policy,home){
  if(execution.active===active&&execution.policy===policy&&execution.home===home)return;
  execution={active,policy,home};
  homeScheduler.setPriorities(Object.fromEntries(HOME_MODES.map(mode=>[mode==='classic'?'classic':'home-'+mode,{foreground:!home||mode===active,policy}])));
}
export function homePriority(mode){return {foreground:!execution.home||execution.active===mode,policy:execution.policy};}
