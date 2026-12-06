/* global self */
import {openJournal,appendSegment,pruneJournal,readHistoryPage} from './journal.js';
import {applyReceipt,getProjection} from './projection.js';
let dbPromise=null,tail=Promise.resolve(),lastMaintenance=0;
const states=new Map();
function database(){if(!dbPromise)dbPromise=openJournal().catch(error=>{dbPromise=null;throw error;});return dbPromise;}
self.onmessage=({data})=>{
  if(data?.type==='history'){
    tail=tail.then(async()=>{
      try{const page=await readHistoryPage(await database(),data.before,data.limit);self.postMessage({type:'history',requestId:data.requestId,...page});}
      catch{self.postMessage({type:'history-error',requestId:data.requestId});}
    });return;
  }
  if(data?.type==='projection'){self.postMessage({type:'projection',projection:getProjection(states)});return;}
  if(data?.type!=='append'||!Array.isArray(data.events)||!data.events.length)return;
  tail=tail.then(async()=>{
    // Compute current health even when local history cannot be written.
    for(const event of data.events)applyReceipt(states,event);
    try{
      const db=await database();
      if(Date.now()-lastMaintenance>60000){await pruneJournal(db);lastMaintenance=Date.now();}
      try{await appendSegment(db,data.events);}
      catch{await pruneJournal(db,Date.now(),{targetBytes:25*1024*1024,maxSegments:40});await appendSegment(db,data.events);}
      self.postMessage({type:'ack',batchId:data.batchId,persisted:true,projection:getProjection(states)});
    }catch{
      self.postMessage({type:'ack',batchId:data.batchId,persisted:false,projection:getProjection(states)});
    }
  }).catch(()=>{self.postMessage({type:'nack',batchId:data.batchId});});
};
