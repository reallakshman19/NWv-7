import {useEffect,useState,useRef} from 'react';
import {createProcessingSession} from './processingSession.js';
import {homeScheduler} from './homeExecution.js';
import {beginOperation} from '../../data/diagnosticsStore.js';

// Session ownership follows the mounted layout, not individual data batches.
// New inputs cancel obsolete work while retaining the previous reading surface.
export function useHomeProcessing({mode,rows,preferences,now,makeWorker,steps,initial,reconcile,foreground=true,executionPolicy='on-demand'}){
  const [state,setState]=useState(()=>({value:initial,processing:false,warning:null,committed:null,settled:null}));
  const serial=useRef(0),session=useRef(null);
  const priority=useRef({foreground,policy:executionPolicy});
  useEffect(()=>{
    priority.current={foreground,policy:executionPolicy};
    homeScheduler.setPriority(mode,foreground,executionPolicy);
  },[mode,foreground,executionPolicy]);
  useEffect(()=>{
    const owned=createProcessingSession(makeWorker,steps);session.current=owned;
    return()=>{owned.dispose();session.current=null;};
  },[makeWorker,steps]);
  useEffect(()=>{
    const controller=new AbortController(),id=++serial.current;
    const input={id,rows,preferences,now};
    const active=()=>!controller.signal.aborted;
    const timer=setTimeout(()=>{
      if(!active()||!session.current)return;
      setState(old=>({...old,processing:true,warning:null}));
      let finish=()=>{};
      const owned=session.current;
      homeScheduler.schedule({mode,...priority.current,signal:controller.signal,run:()=>{
        finish=beginOperation({moduleId:mode==='home-timeline'?'homeTimeline':'homeNewspaper',scopeId:mode,operation:'home-composition',stage:mode==='home-timeline'?'deduplication':'ranking'});
        return owned.run(input,{signal:controller.signal,onFallback:()=>{if(active())setState(old=>({...old,warning:'Background processing unavailable; using cooperative processing.'}));}});
      }})
        .then(({value,stats,fallback})=>{
          const count=Array.isArray(value)?value.length:(value.headlines?.length||0)+(value.leads?.length||0)+(value.briefs?.length||0);
          finish({outcome:count?'success':'empty',usable:count>0,delivery:fallback?'fallback':'primary',metrics:{inputCount:rows.length,outputCount:count,checkedCount:stats.misses||0,skippedCount:stats.hits||0}});
          if(active())setState(old=>({value:reconcile?reconcile(old.value,value):value,processing:false,warning:old.warning,committed:input,settled:input}));
        }).catch(()=>{
          finish({outcome:active()?'failed':'cancelled',usable:active()?false:null,reasonCodes:active()?['PROC-05']:[]});
          if(active())setState(old=>({...old,processing:false,settled:input,warning:'Processing interrupted; previous content retained.'}));
        });
    },40);
    return()=>{clearTimeout(timer);controller.abort();};
  },[mode,rows,preferences,now,makeWorker,steps,reconcile]);
  const matches=input=>input?.rows===rows&&input?.preferences===preferences&&input?.now===now;
  return {...state,processing:state.processing||!matches(state.settled),current:matches(state.committed)};
}
