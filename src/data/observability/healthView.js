import {condition} from './catalog.js';
import {scopedPageHealth,currentModules} from './scopeSelection.js';
const rank={critical:7,major:6,degraded:5,unknown:4,updating:3,healthy:2,inactive:1};
const faults=new Set(['critical','major','degraded']);
export function routeHealthId(pathname){
 const root=String(pathname||'/').split('/').filter(Boolean)[0];
 return root||'main';
}
export function conditionLabel(code){return code?condition(code).name.toLowerCase().replaceAll('_',' '):'No observation';}
export function selectHealthView(projection,page,...args){
 const [,selection=null,roster={}]=args;
 // Capture OFF disables history collection, never the operational projection.
 const p=scopedPageHealth(projection,page,selection,roster);
 if(!p)return {severity:'unknown',condition:'FEED-14',activity:false,count:0};
 const distinct=new Set((p.issues||[]).map(row=>row.incident?.id||row.key||row.moduleId));
 return {severity:p.severity,condition:p.condition,activity:!!p.activity,count:distinct.size};
}
export function healthSignature(projection,page,capture,status,selection=null,roster={}){const x=selectHealthView(projection,page,capture,selection,roster);const parts=[x.severity,x.condition||'',x.activity?'1':'0',x.count];if(status){const worker=observabilityHealth(status,projection);parts.push(faults.has(worker.severity)?worker.condition:'');}return parts.join('|');}
export function applicationHealth(projection,roster={}){
 const modules=Object.values(currentModules(projection,roster)).filter(x=>x.moduleId!=='diagnostics');
 if(!modules.length)return {severity:'unknown',condition:'FEED-14',activity:false,count:0};
 const top=modules.reduce((a,b)=>rank[b.severity]>rank[a.severity]?b:a);
 return {...top,activity:modules.some(x=>x.activity),count:new Set(modules.filter(x=>faults.has(x.severity)).map(x=>x.incident?.id||x.key||x.moduleId)).size};
}
export function observabilityHealth(status,projection){
 if(projection?.emergency)return {severity:'degraded',condition:'OBS-02'};
 if(status?.workerUnsupported)return {severity:'degraded',condition:'OBS-02'};
 if(status?.failures>0)return {severity:'degraded',condition:'OBS-02'};
 if(status?.persistenceAvailable===false)return {severity:'degraded',condition:'OBS-03'};
 if(status?.priorUncertainBatches>0||status?.priorCustodyEvictions>0||status?.github?.uncertainEvictions>0)return {severity:'degraded',condition:'OBS-05'};
 if(projection?.projectionOverflow>0)return {severity:'degraded',condition:'OBS-08'};
 if(status?.dropped>0||status?.totalDropped>0||status?.unpersisted>0||status?.liveDropped>0||status?.storage?.dropped>0||status?.sessionLost>0||status?.priorSessionEvictions>0)return {severity:'degraded',condition:'OBS-05'};
 if(!status?.workerAvailable||!projection)return {severity:'unknown',condition:'FEED-14'};
 return {severity:'healthy',condition:'OBS-12'}; // worker health, not durable-storage success
}
