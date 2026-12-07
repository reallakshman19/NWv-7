import {useEffect,useState} from 'react';
import {readEditions,saveEdition,retainEditions,editionSlot} from './editionArchive.js';
import {readHomeState,readHomeMemory,writeHomeState,subscribeHomeState} from '../homeStorage.js';
const key='nw.home.newspaper.editions.v1';
export function mergeEditionEntries(a,b,days=30,now=Date.now()){
  const map=new Map();for(const entry of [...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])])if(entry?.day&&(!map.has(entry.day)||entry.savedAt>=map.get(entry.day).savedAt))map.set(entry.day,entry);
  return retainEditions([...map.values()],days,now);
}
export function useEditionArchive(liveEdition,days,schedule,now,processing,at){
  const [entries,setEntries]=useState(()=>readHomeMemory(key)||[]);
  const [selected,setSelected]=useState('live'),[warning,setWarning]=useState(null),[hydrated,setHydrated]=useState(false);
  useEffect(()=>{
    let active=true;
    const hydrate=raw=>{
      if(!active)return;
      const restored=readEditions({getItem:()=>JSON.stringify(raw)},30);
      setEntries(old=>mergeEditionEntries(restored,old,30,Date.now()));setHydrated(true);
    };
    void readHomeState(key).then(hydrate);
    const unsubscribe=subscribeHomeState(key,hydrate);
    return()=>{active=false;unsubscribe();};
  },[]);
  const retained=retainEditions(entries,days,now);
  const selectedEntry=retained.find(entry=>entry.day===selected);
  const save=()=>{
    if(!liveEdition.headlines.length&&!liveEdition.leads.length&&!liveEdition.briefs.length){setWarning('No current articles to save. Existing editions remain available.');return;}
    const next=saveEdition(retained,liveEdition,days,Date.now(),schedule);
    setEntries(next);
    void writeHomeState(key,next,{merge:mergeEditionEntries}).then(kind=>setWarning(kind==='memory'?'Edition retained for this session; device storage unavailable.':null));
  };
  useEffect(()=>{
    if(!hydrated||schedule==='manual'||processing||!at||!liveEdition.headlines.length)return;
    const slot=editionSlot(now,schedule);if(entries.some(entry=>entry.day===slot))return;
    const timer=setTimeout(()=>{
      const next=saveEdition(entries,liveEdition,days,now,schedule);setEntries(next);
      void writeHomeState(key,next,{merge:mergeEditionEntries}).then(kind=>setWarning(kind==='memory'?'Edition retained for this session; device storage unavailable.':null));
    },250);
    return()=>clearTimeout(timer);
  },[hydrated,entries,liveEdition,days,schedule,now,processing,at]);
  return {entries:retained,selected:selectedEntry?.day||'live',selectedEdition:selectedEntry?.edition||null,setSelected,save,warning};
}
