import {useEffect,useState} from 'react';
import {readEditions,saveEdition,persistEditions,retainEditions,editionSlot} from './editionArchive.js';
function storage(){try{return localStorage;}catch{return null;}}
export function useEditionArchive(liveEdition,days,schedule,now,processing,at){
  const [entries,setEntries]=useState(()=>readEditions(storage(),days));
  const [selected,setSelected]=useState('live');
  const [warning,setWarning]=useState(null);
  const retained=retainEditions(entries,days,now);
  const selectedEntry=retained.find(entry=>entry.day===selected);
  const save=()=>{
    const next=saveEdition(retained,liveEdition,days,now,schedule);
    setEntries(next);
    setWarning(persistEditions(storage(),next)?null:'Edition retained for this session; device storage unavailable.');
  };
  useEffect(()=>{
    if(schedule==='manual'||processing||!at||!liveEdition.headlines.length)return;
    const slot=editionSlot(now,schedule);
    if(entries.some(entry=>entry.day===slot))return;
    // Save the first available edition within the slot while the app is open.
    const timer=setTimeout(()=>{
      const next=saveEdition(entries,liveEdition,days,now,schedule);
      setEntries(next);
      setWarning(persistEditions(storage(),next)?null:'Edition retained for this session; device storage unavailable.');
    },250);
    return()=>clearTimeout(timer);
  },[entries,liveEdition,days,schedule,now,processing,at]);
  return {entries:retained,selected:selectedEntry?.day||'live',selectedEdition:selectedEntry?.edition||null,setSelected,save,warning};
}
