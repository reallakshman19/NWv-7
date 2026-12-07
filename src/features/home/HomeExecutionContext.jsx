import React,{useEffect,useMemo,useState} from 'react';
import {HomeExecutionContext as ExecutionContext} from './useHomeExecution.js';
import {HOME_MODES,normalizeHomeMode,normalizeHomeExecution} from './homeSettings.js';
import {enabledHomeModes,setHomeExecution,constrainedHomeDevice} from './homeExecution.js';
import {getWorkloadStatus} from '../../data/observability/runtime.js';
export function HomeExecutionProvider({path,settings,children}){
  const active=normalizeHomeMode(settings?.uiMode),policy=normalizeHomeExecution(settings?.homeExecution);
  const [warmed,setWarmed]=useState([]);
  useEffect(()=>{setHomeExecution(active,policy,path==='/');},[path,active,policy]);
  useEffect(()=>()=>setHomeExecution('classic','on-demand',false),[]);
  // Active mode is always enabled synchronously; idle warming is optional.
  useEffect(()=>{
    if(path!=='/'||policy!=='adaptive'){setWarmed([]);return;}
    setWarmed(old=>old.includes(active)?old:[...old,active]);
    let disposed=false,timer=null,idle=null;
    const remaining=HOME_MODES.filter(name=>name!==active);
    let index=0,firstAttempt=Date.now();
    const constrained=constrainedHomeDevice();
    const cancel=()=>{clearTimeout(timer);if(idle!=null)globalThis.cancelIdleCallback?.(idle);timer=null;idle=null;};
    const next=()=>{
      if(disposed||index>=remaining.length||document.visibilityState==='hidden')return;
      timer=setTimeout(()=>{
        const warm=()=>{
          idle=null;if(disposed||document.visibilityState==='hidden')return;
          const status=getWorkloadStatus();
          if(status.mode!=='idle'&&Date.now()-firstAttempt<20000){next();return;}
          const name=remaining[index++];firstAttempt=Date.now();setWarmed(old=>old.includes(name)?old:[...old,name]);next();
        };
        if(typeof globalThis.requestIdleCallback==='function')idle=globalThis.requestIdleCallback(warm,{timeout:3000});
        else warm();
      },constrained?6000:index===0?3500:4500);
    };
    const visibility=()=>{cancel();if(document.visibilityState==='visible')next();};
    document.addEventListener('visibilitychange',visibility);next();
    return()=>{disposed=true;cancel();document.removeEventListener('visibilitychange',visibility);};
  },[path,policy,active]);
  const enabled=useMemo(()=>path==='/'?enabledHomeModes(active,policy,warmed):[],[path,active,policy,warmed]);
  const value=useMemo(()=>({active,policy,enabled}),[active,policy,enabled]);
  return <ExecutionContext.Provider value={value}>{children}</ExecutionContext.Provider>;
}
