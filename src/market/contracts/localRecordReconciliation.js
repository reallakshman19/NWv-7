// Pure three-way reconciliation: preserve independent changes, do not silently
// choose between competing edits to the same financial record.
const stable=v=>v===undefined?'undefined':Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v);
export const sameRecord=(a,b)=>stable(a)===stable(b);
const conflict=path=>{throw Error('Concurrent edit to '+path);};
function choose(base,local,remote,path){
 if(sameRecord(local,remote)||sameRecord(base,remote))return local;
 if(sameRecord(base,local))return remote;
 return conflict(path);
}
function byId(rows){if(!Array.isArray(rows)||rows.some(x=>!x||typeof x.id!=='string')||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('Invalid record identity');return new Map(rows.map(x=>[x.id,x]));}
function mergeRows(base,local,remote,merge,path){
 const b=byId(base),l=byId(local),r=byId(remote),out=[];
 for(const id of new Set([...r.keys(),...l.keys(),...b.keys()])){
  const bv=b.get(id),lv=l.get(id),rv=r.get(id);
  let value;
  if(!bv||!lv||!rv||sameRecord(lv,rv)||sameRecord(bv,lv)||sameRecord(bv,rv))value=choose(bv,lv,rv,path);
  else value=merge(bv,lv,rv);
  if(value!==undefined)out.push(value);
 }
 return out;
}
function mergeMarks(base,local,remote){
 const out={};
 for(const key of new Set([...Object.keys(base||{}),...Object.keys(local||{}),...Object.keys(remote||{})])){
  const value=choose(base?.[key],local?.[key],remote?.[key],'price mark');
  if(value!==undefined)Object.defineProperty(out,key,{value,enumerable:true,writable:true,configurable:true});
 }
 return out;
}
function mergePortfolio(base,local,remote){
 const out={...remote};
 for(const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])){
  if(['transactions','manualPriceMarks','updatedAt'].includes(key))continue;
  const value=choose(base[key],local[key],remote[key],'portfolio field');
  if(value===undefined)delete out[key];else out[key]=value;
 }
 out.transactions=mergeRows(base.transactions,local.transactions,remote.transactions,()=>conflict('transaction'),'transaction');
 out.manualPriceMarks=mergeMarks(base.manualPriceMarks,local.manualPriceMarks,remote.manualPriceMarks);
 out.updatedAt=[local.updatedAt,remote.updatedAt].filter(Boolean).sort().at(-1);
 return out;
}
export function reconcilePortfolioRecords(base,local,remote,max=5){
 if(![1,2].includes(base?.version)||![base,local,remote].every(v=>v?.version===base.version&&v.archiveGeneration===base.archiveGeneration&&Array.isArray(v.portfolios)))throw Error('Unreadable or replaced portfolio record');
 const portfolios=mergeRows(base.portfolios,local.portfolios,remote.portfolios,mergePortfolio,'portfolio');
 if(!portfolios.length||portfolios.length>max)throw Error('Concurrent edit exceeds portfolio capacity');
 const preferred=base.activePortfolioId===local.activePortfolioId?remote.activePortfolioId:local.activePortfolioId;
 return {...remote,...local,revision:Math.max(Number(remote.revision)||0,Number(local.revision)||0)+1,portfolios,activePortfolioId:portfolios.some(p=>p.id===preferred)?preferred:portfolios[0].id};
}
export function reconcileSavedKeys(base,local,remote,max){
 if(![base,local,remote].every(a=>Array.isArray(a)&&a.every(x=>typeof x==='string')&&new Set(a).size===a.length))throw Error('Unreadable saved list');
 const b=new Set(base),l=new Set(local),r=new Set(remote);
 const members=new Set([...remote,...local].filter(k=>b.has(k)?l.has(k)&&r.has(k):l.has(k)||r.has(k)));
 const common=base.filter(k=>members.has(k));
 const shared=new Set(common);
 const localOrder=local.filter(k=>shared.has(k)),remoteOrder=remote.filter(k=>shared.has(k));
 const reordered=choose(common,localOrder,remoteOrder,'saved-list order');
 const order=sameRecord(common,localOrder)?remote:local;
 const ordered=[...order,...reordered,...remote,...local].filter(k=>members.has(k));
 const result=[...new Set(ordered)];
 if(result.length>max)throw Error('Concurrent edit exceeds saved-list capacity');
 return result;
}
export function retainMarketConflict(storage,key,record){
 const suffix=globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
 const recoveryKey=key+'.conflict.'+suffix;
 try{const raw=typeof record==='string'?record:JSON.stringify(record);storage.setItem(recoveryKey,raw);return storage.getItem(recoveryKey)===raw?recoveryKey:null;}catch{return null;}
}
export function listMarketConflicts(storage,key){
 try{return Array.from({length:storage.length},(_,i)=>storage.key(i)).filter(k=>k?.startsWith(key+'.conflict.')).sort().map(k=>({key:k,raw:storage.getItem(k)})).filter(x=>x.raw!=null);}catch{return [];}
}

// Serialize actual browser UI mutations per storage record where supported.
// No network, polling or locks held across provider fetches. Unsupported/denied
// Web Locks fall back to the optimistic reconciliation and recovery path.
export function runMarketWrite(key,task,locks=globalThis.navigator?.locks){
 if(!locks?.request)return task();
 let entered=false;
 const execute=()=>{entered=true;return task();};
 try{
  return Promise.resolve(locks.request('market-local:'+key,{mode:'exclusive'},execute))
   .catch(error=>entered?{ok:false,error:error?.message||'Local write failed'}:task());
 }catch(error){return entered?{ok:false,error:error?.message||'Local write failed'}:task();}
}
export function finishMarketWrite(value,finish){
 return value&&typeof value.then==='function'?value.then(finish,error=>finish({ok:false,error:error?.message||'Local write failed'})):finish(value);
}
