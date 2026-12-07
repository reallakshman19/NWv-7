import {createMemoryMailbox} from './memoryMailbox.js';
import {isUrgent} from './workerScheduler.js';
import {eventMatches,normalizeHistoryQuery} from './historyIndex.js';
import {aggregateDelta} from './historyAggregates.js';
// Volatile only. Capture does not open IndexedDB, make network requests, or
// imply a committed journal. Only an explicit authorized upload is durable.
export function createSessionHistory({capacity=1500,clock=Date.now}={}){
 const events=new Map();let dropped=0,uploaded=0;
 const index=createMemoryMailbox({capacity,isUrgent});
 function append(event){const lost=index.push(event);if(lost){dropped++;events.delete(lost.eventId);}if(lost!==event)events.set(event.eventId,event);return lost;}
 function snapshot(){return [...events.values()];}
 function status(){return {storage:'memory-only',retained:events.size,capacity,dropped,uploaded};}
 function acknowledge(ids){const set=new Set(ids);let removed=0;for(const id of set)if(events.delete(id))removed++;
   // Rebuild only after explicit upload, not during production ingestion.
   const rest=snapshot();index.clear();for(const e of rest)index.push(e);uploaded+=removed;return removed;}
 function search(raw={}){
   const q=normalizeHistoryQuery(raw),rows=[],all=snapshot().reverse();
   if(q.dimension==='incident')return {rows,next:null,indexComplete:false,timeBasis:'observation',incidentIndexCoverage:'not-indexed-in-session',storage:'memory-only'};
   const filtered=all.filter(e=>eventMatches(e,q)&&(!q.before||e.observedAt<q.before.createdAt||e.observedAt===q.before.createdAt&&e.eventId<q.before.id)).sort((a,b)=>b.observedAt-a.observedAt||b.eventId.localeCompare(a.eventId));
   for(const e of filtered.slice(0,q.limit))rows.push({segment:{id:e.eventId,createdAt:e.observedAt,ordinal:e.sequence,events:[e]},matchingEventIds:[e.eventId],incidentTransitions:[]});
   const last=rows.at(-1)?.segment;return {rows,next:filtered.length>q.limit?{createdAt:last.createdAt,id:last.id}:null,indexComplete:dropped===0,timeBasis:'observation',storage:'memory-only'};
 }
 function aggregates({from=0,to=clock(),period='day',moduleId=null,limit=100}={}){
   const rows=aggregateDelta(snapshot().filter(e=>e.observedAt>=from&&e.observedAt<=to)).filter(e=>e.period===period&&(!moduleId||e.moduleId===moduleId)).sort((a,b)=>b.bucketAt-a.bucketAt);
   const max=Math.max(1,Math.min(500,Number(limit)||100));return {rows:rows.slice(0,max),truncated:rows.length>max||dropped>0,coverage:'retained-session-observations-not-durable'};
 }
 return {append,snapshot,status,acknowledge,search,aggregates};
}
