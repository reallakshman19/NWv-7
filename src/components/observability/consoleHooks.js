import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {getHealthProjection,subscribeHealthProjection,getDispatchSnapshot,subscribeDispatchStatus,requestDiagnosticHistory} from '../../data/observability/runtime.js';
export function useHealthData(){return {projection:useSyncExternalStore(subscribeHealthProjection,getHealthProjection,getHealthProjection),worker:useSyncExternalStore(subscribeDispatchStatus,getDispatchSnapshot,getDispatchSnapshot)};}
export function useInvestigation(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');const active=useRef(false),controller=useRef(null);
 useEffect(()=>{active.current=true;return()=>{active.current=false;controller.current?.abort();};},[]);
 async function run(fn){if(controller.current)return;const c=new AbortController();controller.current=c;setBusy(true);setMessage('');
 try{const value=await fn(c.signal);if(active.current&&!c.signal.aborted)return value;}
 catch(e){if(active.current)setMessage(c.signal.aborted?'Cancelled':String(e?.message||'Unavailable').replaceAll('_',' ').slice(0,160));}
 finally{if(controller.current===c){controller.current=null;if(active.current)setBusy(false);}}}
 return {busy,message,setMessage,run,cancel:()=>controller.current?.abort(),request:(action,args={})=>run(signal=>requestDiagnosticHistory(action,args,{signal}))};
}
export function downloadJson(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
