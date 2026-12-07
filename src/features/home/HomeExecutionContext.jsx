import React,{useEffect,useMemo,useState} from 'react';
import {HomeExecutionContext as ExecutionContext} from './useHomeExecution.js';
import {HOME_MODES,normalizeHomeMode,normalizeHomeExecution} from './homeSettings.js';
import {enabledHomeModes,setHomeExecution,constrainedHomeDevice} from './homeExecution.js';
import {getWorkloadStatus} from '../../data/observability/runtime.js';
const EMPTY_MODES=Object.freeze([]);
export function HomeExecutionProvider({path,settings,children}){
  const active=normalizeHomeMode(settings?.uiMode),policy=normalizeHomeExecution(settings?.homeExecution);
  const home=path==='/';
  const [warmed,setWarmed]=useState(EMPTY_MODES);
  useEffect(()=>{setHomeExecution(active,policy,home);},[home,active,policy]);
  useEffect(()=>()=>setHomeExecution('classic','on-demand',false),[]);
  // Active mode is always enabled synchronously; idle warming is optional.
  useEffect(()=>{
    if(!home||policy!=='adaptive'){setWarmed(old=>old.length?EMPTY_MODES:old);return;}
    setWarmed(old=>old.includes(active)?old:[...old,active]);
    let disposed=false,timer=null,idle=null;
    const remaining=HOME_MODES.filter(name=>name!==active);
    let index=0;
    const constrained=constrainedHomeDevice();
    const cancel=()=>{clearTimeout(timer);if(idle!=null)globalThis.cancelIdleCallback?.(idle);timer=null;idle=null;};
    const next=()=>{
      if(disposed||index>=remaining.length||document.visibilityState==='hidden')return;
      timer=setTimeout(()=>{
        const warm=()=>{
          idle=null;if(disposed||document.visibilityState==='hidden')return;
          const status=getWorkloadStatus();
          if(status.mode!=='idle'||status.cpuAvailable===false||status.hidden){next();return;}
          const name=remaining[index++];setWarmed(old=>old.includes(name)?old:[...old,name]);next();
        };
        if(typeof globalThis.requestIdleCallback==='function')idle=globalThis.requestIdleCallback(warm,{timeout:3000});
        else warm();
      },constrained?6000:index===0?3500:4500);
    };
    const visibility=()=>{cancel();if(document.visibilityState==='visible')next();};
    document.addEventListener('visibilitychange',visibility);next();
    return()=>{disposed=true;cancel();document.removeEventListener('visibilitychange',visibility);};
  },[home,policy,active]);
  const enabled=useMemo(()=>home?enabledHomeModes(active,policy,warmed):EMPTY_MODES,[home,active,policy,warmed]);
  const value=useMemo(()=>({active,policy,enabled}),[active,policy,enabled]);
  return <ExecutionContext.Provider value={value}>{children}</ExecutionContext.Provider>;
}
