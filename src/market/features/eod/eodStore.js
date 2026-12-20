// Private, local-session DB. A validated report and receipt commit together.
import {intakeDecision,receiptOf,collectIdentitySeries} from './eodSession.js';
const DB='nw-market-eod-sessions';
function open(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('sessions',{keyPath:'id'});
      request.result.createObjectStore('receipts',{keyPath:'id'});
    };
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
}
export async function commitSession(session){
  const db=await open();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(['sessions','receipts'],'readwrite'),receipts=tx.objectStore('receipts'),q=receipts.get(session.id);let result;
    q.onsuccess=()=>{
      result=intakeDecision(q.result,session);
      if(result.state==='SAVED'){tx.objectStore('sessions').put(session);receipts.put(receiptOf(session));}
    };
    tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Session transaction aborted'));
  });}finally{db.close();}
}
export async function listSessions(){
  const db=await open();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('receipts','readonly'),q=tx.objectStore('receipts').getAll();
    tx.oncomplete=()=>resolve(q.result.sort((a,b)=>b.date.localeCompare(a.date)));tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
}
export async function querySeries(key){
  const db=await open(),venue=key.split(':')[0];
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('sessions','readonly'),q=tx.objectStore('sessions').openCursor(IDBKeyRange.bound(venue+'|',venue+'|\uffff')),matched=[];
    q.onsuccess=()=>{
      const cursor=q.result;if(!cursor)return;
      const {rows,...receipt}=cursor.value;
      matched.push({...receipt,rows:rows.filter(row=>row.key===key)});
      cursor.continue();
    };
    tx.oncomplete=()=>{try{resolve(collectIdentitySeries(matched,key));}catch(e){reject(e);}};tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
}
export async function deleteSession(id){
  const db=await open();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(['sessions','receipts'],'readwrite');
    tx.objectStore('sessions').delete(id);tx.objectStore('receipts').delete(id);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Delete aborted'));
  });}finally{db.close();}
}

export async function observedListings(venue){
  const receipts=await listSessions(),latest=receipts.find(r=>r.venue===venue);
  if(!latest)throw new Error('No saved '+venue+' session');
  const db=await open();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('sessions','readonly'),q=tx.objectStore('sessions').get(latest.id);
    tx.oncomplete=()=>resolve({receipt:latest,rows:q.result.rows.map(({key,date,series,securityId,isin,ticker,name})=>({key,date,series,securityId,isin,ticker,name}))});
    tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
}
