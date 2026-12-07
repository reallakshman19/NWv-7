import {useEffect,useState,useRef} from 'react';
import {processHomeArticles} from './processingResource.js';

// Each mounted layout owns its worker and latest committed output. New
// inputs supersede obsolete work without clearing the existing reading surface.
export function useHomeProcessing({rows,preferences,now,makeWorker,steps,initial,reconcile}){
  const [state,setState]=useState(()=>({value:initial,processing:false,warning:null}));
  const serial=useRef(0);
  useEffect(()=>{
    const controller=new AbortController(),id=++serial.current;
    const input={id,rows,preferences,now};
    const active=()=>!controller.signal.aborted;
    const timer=setTimeout(()=>{
      if(!active())return;
      setState(old=>({...old,processing:true,warning:null}));
      processHomeArticles({makeWorker,steps,input,signal:controller.signal,
        onFallback:()=>{if(active())setState(old=>({...old,warning:'Background processing unavailable; using cooperative processing.'}));}
      }).then(value=>{
        if(active())setState(old=>({value:reconcile?reconcile(old.value,value):value,processing:false,warning:old.warning}));
      }).catch(()=>{
        if(active())setState(old=>({...old,processing:false,warning:'Processing interrupted; previous content retained.'}));
      });
    },40);
    return()=>{clearTimeout(timer);controller.abort();};
  },[rows,preferences,now,makeWorker,steps,reconcile]);
  return state;
}
