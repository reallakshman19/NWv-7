// UI-only labels; never passed into receipts, worker messages or export.
const labels=new Map(),LIMIT=256;
export function setScopeLabel(moduleId,id,label){
 if(!id||typeof label!=='string'||!label.trim())return;
 const key=moduleId+'|'+id;labels.delete(key);labels.set(key,label.trim().slice(0,100));
 if(labels.size>LIMIT)labels.delete(labels.keys().next().value);
}
export function getScopeLabel(moduleId,id){return labels.get(moduleId+'|'+id)||null;}
