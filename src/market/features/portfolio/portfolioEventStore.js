import { findNewOversell, normalizePortfolioEvent } from './portfolioEvents.js';
import { runMarketWrite } from '../../contracts/localRecordReconciliation.js';
import {EVENT_DB,WORKSPACE_ROOT_KEY as portfolioKey,markWorkspaceWrite,readWorkspaceRoot,scopedDatabase,workspaceGeneration} from '../../contracts/marketWorkspaceState.js';
const eventRange = id => IDBKeyRange.bound(id+'|',id+'|\uffff');
function open(generation){return new Promise((resolve,reject)=>{
  const q=indexedDB.open(scopedDatabase(EVENT_DB,generation),1);
  q.onupgradeneeded=()=>q.result.createObjectStore('events',{keyPath:'key'});
  q.onsuccess=()=>{q.result.onversionchange=()=>q.result.close();resolve(q.result);};q.onerror=()=>reject(q.error);
});}
export async function readEvents(portfolioId,generation=workspaceGeneration()){
  const db=await open(generation);try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('events','readonly'),q=tx.objectStore('events').getAll(eventRange(portfolioId));
    tx.oncomplete=()=>resolve(q.result.map(r=>r.event));tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Account read aborted'));
  });}finally{db.close();}
}

async function editEvents(portfolioId, patch) {
  const initialGeneration=workspaceGeneration();
  const result = await runMarketWrite(portfolioKey, async () => {
    const root=readWorkspaceRoot(),generation=root?.archiveGeneration??null;
    if(initialGeneration!==generation)throw new Error('Workspace was restored in another tab. Reload the account and retry.');
    const portfolio=root?.portfolios.find(p=>p.id===portfolioId);
    if(!portfolio)throw new Error('The selected account is no longer available');
    const trades=portfolio.transactions??[];
    markWorkspaceWrite();
    const db = await open(generation);
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('events', 'readwrite');
        const store = tx.objectStore('events');
        const request = store.getAll(eventRange(portfolioId));
        let result, error;
        request.onsuccess = () => {
          try {
            const previous = new Map(request.result.map(row => [row.event.id, row.event]));
            const next = new Map(previous);
            result = patch(next);
            const problem = findNewOversell(trades, trades, [...previous.values()], [...next.values()]);
            if (problem) throw new Error(problem.message);
            for (const [id, event] of next) {
              if (!previous.has(id)) store.put({ key: portfolioId + '|' + id, event });
            }
            for (const id of previous.keys()) {
              if (!next.has(id)) store.delete(portfolioId + '|' + id);
            }
          } catch (cause) {
            error = cause;
            tx.abort();
          }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(error ?? tx.error ?? new Error('Event update aborted'));
      });
    } finally {
      db.close();
    }
  });
  if (result?.ok === false) throw new Error(result.error);
  return result;
}

export async function saveEvents(portfolioId,raw){
  if(!Array.isArray(raw)||!raw.length)throw new Error('No events to save');
  const events=raw.map(normalizePortfolioEvent),ids=new Map();
  for(const e of events){const prior=ids.get(e.id);if(prior&&JSON.stringify(prior)!==JSON.stringify(e))throw new Error('Conflicting event ID '+e.id);ids.set(e.id,e);}
  return editEvents(portfolioId, next => {
    let added=0,skipped=0,conflicts=0;
    for(const e of ids.values()){
      const prior = next.get(e.id);
      if (prior) {
        if (JSON.stringify(prior) === JSON.stringify(e)) skipped++;
        else conflicts++;
      } else {
        next.set(e.id, e);
        added++;
      }
    }
    return {added,skipped,conflicts};
  });
}
export async function removeEvent(portfolioId,id){
  return editEvents(portfolioId, next => { next.delete(id); });
}

// Remove staged events only for a newly generated restore ID.
export async function deletePortfolioEvents(portfolioId,generation){
  const db=await open(generation);try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('events','readwrite');
    tx.objectStore('events').delete(IDBKeyRange.bound(portfolioId+'|',portfolioId+'|\uffff'));
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error??new Error('Staged event cleanup aborted'));
  });}finally{db.close();}
}

export async function stageAccountEvents(accounts,generation){
  const db=await open(generation);
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('events','readwrite',{durability:'strict'}),store=tx.objectStore('events');
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error('Account restore transaction aborted'));tx.onerror=()=>reject(tx.error);
    try{
      for(const {portfolioId,events} of accounts){
        if(typeof portfolioId!=='string'||!portfolioId||portfolioId.includes('|'))throw new Error('Invalid backup account ID');
        for(const raw of events){const event=normalizePortfolioEvent(raw);store.add({key:portfolioId+'|'+event.id,event});}
      }
    }catch(error){tx.abort();reject(error);}
  });}finally{db.close();}
}
