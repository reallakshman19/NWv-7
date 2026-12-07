import {HOME_MODES,normalizeHomeMode,normalizeHomeExecution} from './homeSettings.js';

export function enabledHomeModes(active,policy,warmed=[]){
  const mode=normalizeHomeMode(active),execution=normalizeHomeExecution(policy);
  return HOME_MODES.filter(name=>name===mode||execution==='parallel'||execution==='adaptive'&&warmed.includes(name));
}

// No foreground job waits on a background job. Background admission limits
// only CPU-heavy composition, never navigation, article delivery or storage.
export function createHomeScheduler(){
  const queued=[],running=new Set();
  const abortError=()=>new DOMException('Home composition superseded','AbortError');
  function pump(){
    for(;;){
      let index=queued.findIndex(job=>job.foreground);
      if(index<0){
        const background=[...running].filter(job=>!job.foreground).length;
        index=queued.findIndex(job=>background<(job.policy==='parallel'?2:1));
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
  function setPriority(mode,foreground,policy){
    for(const job of [...queued,...running])if(job.mode===mode){job.foreground=foreground;job.policy=policy;}
    pump();
  }
  return {schedule,setPriority};
}
export const homeScheduler=createHomeScheduler();
