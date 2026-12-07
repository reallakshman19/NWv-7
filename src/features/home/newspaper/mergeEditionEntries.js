import {retainEditions} from './editionArchive.js';
export function mergeEditionEntries(a,b,days=30,now=Date.now()){
  const map=new Map();for(const entry of [...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])])if(entry?.day&&(!map.has(entry.day)||entry.savedAt>=map.get(entry.day).savedAt))map.set(entry.day,entry);
  return retainEditions([...map.values()],days,now);
}
