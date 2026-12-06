/* global self */
import {openJournal,appendSegment,pruneJournal} from './journal.js';
let dbPromise=null,tail=Promise.resolve(),lastMaintenance=0;
function database(){if(!dbPromise)dbPromise=openJournal().catch(error=>{dbPromise=null;throw error;});return dbPromise;}
self.onmessage=({data})=>{
  if(data?.type!=='append'||!Array.isArray(data.events)||!data.events.length)return;
  // Serialized worker writes; main thread never awaits this.
  tail=tail.then(async()=>{
    try{
      const db=await database();
      if(Date.now()-lastMaintenance>60000){await pruneJournal(db);lastMaintenance=Date.now();}
      try{await appendSegment(db,data.events);}
      catch(error){
        // Quota/transaction failure: one bounded cleanup and retry, never
        // recursively retry or block the application.
        await pruneJournal(db,Date.now(),{targetBytes:25*1024*1024,maxSegments:40});
        await appendSegment(db,data.events);
      }
      self.postMessage({type:'ack',batchId:data.batchId});
    }catch{
      self.postMessage({type:'nack',batchId:data.batchId});
    }
  });
};
