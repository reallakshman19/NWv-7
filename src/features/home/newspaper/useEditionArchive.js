import {useState} from 'react';
import {readEditions,saveEdition,persistEditions,retainEditions} from './editionArchive.js';
function storage(){try{return localStorage;}catch{return null;}}
export function useEditionArchive(liveEdition,days){
  const [entries,setEntries]=useState(()=>readEditions(storage(),days));
  const [selected,setSelected]=useState('live');
  const [warning,setWarning]=useState(null);
  const retained=retainEditions(entries,days);
  const selectedEntry=retained.find(entry=>entry.day===selected);
  const save=()=>{
    const next=saveEdition(retained,liveEdition,days);
    setEntries(next);
    setWarning(persistEditions(storage(),next)?null:'Edition retained for this session; device storage unavailable.');
  };
  return {entries:retained,selected:selectedEntry?.day||'live',selectedEdition:selectedEntry?.edition||null,setSelected,save,warning};
}
