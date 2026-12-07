import {useEffect,useState} from 'react';
import {readEditions,saveEdition,retainEditions,editionSlot} from './editionArchive.js';
import {readHomeState,readHomeMemory,writeHomeState,subscribeHomeState} from '../homeStorage.js';
const key='nw.home.newspaper.editions.v1';
import {mergeEditionEntries} from './mergeEditionEntries.js';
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
    void readHomeState(key,mergeEditionEntries).then(hydrate);
    const unsubscribe=subscribeHomeState(key,hydrate,mergeEditionEntries);
    return()=>{active=false;unsubscribe();};
  },[]);
  const retained=retainEditions(entries,days,now);
  const selectedEntry=retained.find(entry=>entry.day===selected);
  const save=()=>{
    if(!liveEdition.headlines.length&&!liveEdition.leads.length&&!liveEdition.briefs.length){setWarning('No current articles to save. Existing editions remain available.');return;}
    const stamp=Date.now(),slot=editionSlot(stamp,schedule);
    const next=saveEdition(retained,liveEdition,days,stamp,schedule);
    const saved=next.find(entry=>entry.savedAt===stamp&&(entry.day===slot||entry.day===slot+' · Partial'));
    setEntries(old=>mergeEditionEntries(old,next,days,stamp));
    void writeHomeState(key,next,{merge:mergeEditionEntries}).then(kind=>setWarning([!saved?'A newer saved edition was retained; the current reading edition remains available.':saved.day.endsWith(' · Partial')?'Partial edition saved separately; the complete edition is retained.':liveEdition.partial?'Saved the currently available edition while reports are still updating.':null,kind==='memory'?'Edition retained for this session; device storage unavailable.':null].filter(Boolean).join(' ')||null));
  };
  useEffect(()=>{
    if(!hydrated||schedule==='manual'||processing||liveEdition.partial||!at||!liveEdition.headlines.length)return;
    const slot=editionSlot(now,schedule);if(entries.some(entry=>entry.day===slot&&!entry.edition?.partial))return;
    const timer=setTimeout(()=>{
      const next=saveEdition(entries,liveEdition,days,now,schedule);setEntries(old=>mergeEditionEntries(old,next,days,now));
      void writeHomeState(key,next,{merge:mergeEditionEntries}).then(kind=>setWarning(kind==='memory'?'Edition retained for this session; device storage unavailable.':null));
    },250);
    return()=>clearTimeout(timer);
  },[hydrated,entries,liveEdition,days,schedule,now,processing,at]);
  return {entries:retained,selected:selectedEntry?.day||'live',selectedEdition:selectedEntry?.edition||null,setSelected,save,warning};
}
