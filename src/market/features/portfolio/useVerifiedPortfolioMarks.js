import {useEffect,useState,useSyncExternalStore} from 'react';
import {getSourceArchiveRevision,subscribeSourceArchive} from '../eod/eodWorkerClient.js';
import {verifySavedLocalSourceMark} from './localSourceMark.js';

const emptyMarks=Object.freeze({});
const emptyTrades=Object.freeze([]);

// A restored or reloaded receipt stays visible while the worker checks its exact
// observation in the local archive. Neither the saved mark nor the ledger changes.
export function useVerifiedPortfolioMarks(portfolio){
  const marks=portfolio?.manualPriceMarks??emptyMarks;
  const trades=portfolio?.transactions??emptyTrades;
  const revision=useSyncExternalStore(subscribeSourceArchive,getSourceArchiveRevision,getSourceArchiveRevision);
  const [checked,setChecked]=useState(null);
  useEffect(()=>{
    const local=Object.entries(marks).filter(([,mark])=>mark?.localSource);
    if(!local.length)return;
    let current=true;
    Promise.all(local.map(async ([key,mark])=>{
      try{return [key,await verifySavedLocalSourceMark(trades,key,mark)];}
      catch{return [key,mark];}
    })).then(results=>{
      if(current&&revision===getSourceArchiveRevision())setChecked({marks,trades,revision,values:{...marks,...Object.fromEntries(results)}});
    });
    return ()=>{current=false;};
  },[marks,trades,revision]);
  return checked?.marks===marks&&checked.trades===trades&&checked.revision===revision?checked.values:marks;
}
