export const MIB=1024*1024,DAY=86400000;
export const DEFAULT_RETENTION=Object.freeze({days:7,targetMiB:50,hardMiB:100});
const integer=(v,d,min,max)=>Number.isFinite(Number(v))&&v!==null&&v!==''?Math.max(min,Math.min(max,Math.round(Number(v)))):d;
export function normalizeRetention(raw={}){
 const hardMiB=integer(raw.hardMiB,100,10,100);
 return {days:integer(raw.days,7,1,30),targetMiB:Math.min(hardMiB,integer(raw.targetMiB,50,5,100)),hardMiB};
}
export function retentionOptions(raw){
 const p=normalizeRetention(raw);return {targetBytes:p.targetMiB*MIB,hardBytes:p.hardMiB*MIB,retentionMs:p.days*DAY};
}
export async function readRetention(db){
 return new Promise((resolve,reject)=>{const req=db.transaction('meta','readonly').objectStore('meta').get('retention-policy');req.onsuccess=()=>resolve(normalizeRetention(req.result?.policy));req.onerror=()=>reject(req.error);});
}
export async function writeRetention(db,raw){
 const policy=normalizeRetention(raw),tx=db.transaction('meta','readwrite');
 return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve(policy);tx.onabort=()=>reject(tx.error||Error('RETENTION_WRITE_FAILED'));tx.onerror=()=>reject(tx.error);tx.objectStore('meta').put({id:'retention-policy',policy,updatedAt:Date.now()});});
}
