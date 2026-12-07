import {isUrgent} from './workerScheduler.js';
import {eventMatches,normalizeHistoryQuery} from './historyIndex.js';
import {aggregateDelta} from './historyAggregates.js';
// Bounded volatile history, independent of worker custody. Count and
// conservative per-record size estimates prevent large trace accumulation.
const estimate=e=>2048+8192*(e.detail?.rows?.length||0);
const compare=(a,b)=>b.observedAt-a.observedAt||(a.eventId===b.eventId?0:a.eventId>b.eventId?-1:1);
export function createSessionHistory({capacity=1500,maxEstimatedBytes=4*1024*1024,clock=Date.now}={}){
 const entries=new Map(),routine=new Map(),publishedIds=new Set(),publishedEvents=new Set(),days=new Map();
 const dayOf=e=>Math.floor(e.observedAt/86400000);let dropped=0,uploaded=0,bytes=0;
 function remove(id){const entry=entries.get(id);if(!entry)return null;entries.delete(id);routine.delete(id);bytes-=entry.bytes;const day=dayOf(entry.event),group=days.get(day);group?.delete(id);if(group?.size===0)days.delete(day);return entry;}
 function append(event,transition=null){
   if(entries.has(event.eventId)||publishedEvents.has(event.eventId))return [];
   const size=estimate(event),urgent=!!transition||isUrgent(event),lost=[];
   if(size>maxEstimatedBytes){dropped++;return [event];}
   while(entries.size>=capacity||bytes+size>maxEstimatedBytes){
     const first=routine.keys().next();
     if(first.done&&!urgent){dropped++;lost.push(event);return lost;}
     const candidate=first.done?entries.keys().next().value:first.value;
     const removed=remove(candidate);if(!removed)break;dropped++;lost.push(removed.event);
   }
   const row={event,transition,bytes:size};entries.set(event.eventId,row);const day=dayOf(event);if(!days.has(day))days.set(day,new Map());days.get(day).set(event.eventId,row);if(!urgent)routine.set(event.eventId,row);bytes+=size;return lost;
 }
 // Select only the first retained UTC-day group, without copying or scanning
 // every retained observation or converting every timestamp to a date string.
 function publicationBatch(limit=32){
   const first=entries.values().next().value;if(!first)return null;
   const group=days.get(dayOf(first.event)),events=[],transitions=[];
   for(const row of group.values()){events.push(row.event);if(row.transition)transitions.push(row.transition);if(events.length>=Math.max(1,Math.min(100,limit)))break;}
   return {events,transitions};
 }
 function snapshot(){return [...entries.values()].map(x=>x.event);}
 function transitions(events){return events.map(e=>entries.get(e.eventId)?.transition).filter(Boolean);}
 function status(){return {storage:'memory-only',retained:entries.size,capacity,dropped,uploaded,estimatedBytes:bytes,maxEstimatedBytes};}
 function acknowledge(ids,batchId){
   let removed=0,newlyPublished=0;
   const knownBatch=publishedIds.has(batchId);
   for(const id of new Set(ids)){
     if(remove(id))removed++;
     if(!knownBatch&&!publishedEvents.has(id))newlyPublished++;
     publishedEvents.add(id);
   }
   while(publishedEvents.size>4096)publishedEvents.delete(publishedEvents.values().next().value);
   if(!knownBatch){uploaded+=newlyPublished;publishedIds.add(batchId);if(publishedIds.size>256)publishedIds.delete(publishedIds.values().next().value);}
   return removed;
 }
 // Immutable cursor snapshot, bounded per idle unit; retain at most limit+1
 // results rather than sorting all retained observations in a single task.
 function createSearch(raw={}){
   const q=normalizeHistoryQuery(raw),source=[...entries.values()],matched=[];let cursor=0;
   const coverage={evicted:dropped,published:uploaded},incomplete=coverage.evicted>0||coverage.published>0;
   function step(max=64,shouldYield=()=>false){
     const end=Math.min(source.length,cursor+max);
     for(;cursor<end;){
       if(shouldYield())break;
       const {event:e,transition}=source[cursor++];
       if(!eventMatches(e,q)||(q.dimension==='incident'&&transition?.incidentId!==q.value)||q.before&&(e.observedAt>q.before.createdAt||e.observedAt===q.before.createdAt&&e.eventId>=q.before.id))continue;
       matched.push({event:e,transition});matched.sort((a,b)=>compare(a.event,b.event));if(matched.length>q.limit+1)matched.pop();
     }
     return cursor>=source.length;
   }
   function result(){
     const rows=matched.slice(0,q.limit).map(({event:e,transition})=>({segment:{id:e.eventId,createdAt:e.observedAt,ordinal:e.sequence,events:[e]},matchingEventIds:[e.eventId],incidentTransitions:transition?[transition]:[]}));
     const last=rows.at(-1)?.segment;
     return {rows,next:matched.length>q.limit?{createdAt:last.createdAt,id:last.id}:null,indexComplete:!incomplete,coverage,timeBasis:'observation',storage:'memory-only',incidentIndexCoverage:q.dimension==='incident'?'captured-live-transitions':null};
   }
   return {step,result};
 }
 function search(raw){const job=createSearch(raw);while(!job.step()){/* synchronous test/utility cursor */}return job.result();}
 function createAggregateJob({from=0,to=clock(),period='day',moduleId=null,limit=100}={}){
   const source=[...entries.values()],buckets=new Map(),incomplete=dropped>0||uploaded>0;let cursor=0;
   const keys=['count','failed','partial','unknown','success','empty','skipped','dropped','durationMs','timed'];
   function step(max=64,shouldYield=()=>false){
     const chunk=[],end=Math.min(source.length,cursor+Math.max(1,max));
     while(cursor<end&&!shouldYield()){const e=source[cursor++].event;if(e.observedAt>=from&&e.observedAt<=to&&(!moduleId||e.moduleId===moduleId))chunk.push(e);}
     for(const row of aggregateDelta(chunk)){if(row.period!==period)continue;const old=buckets.get(row.id);if(old){for(const k of keys)old[k]+=row[k];}else buckets.set(row.id,row);}
     return cursor>=source.length;
   }
   function result(){const rows=[...buckets.values()].sort((a,b)=>b.bucketAt-a.bucketAt),max=Math.max(1,Math.min(500,Number(limit)||100));return {rows:rows.slice(0,max),truncated:rows.length>max||incomplete,coverage:'retained-session-observations-not-durable'};}
   return {step,result};
 }
 function aggregates(args){const job=createAggregateJob(args);while(!job.step()){/* synchronous utility cursor */}return job.result();}
 return {append,snapshot,transitions,status,acknowledge,createSearch,search,aggregates,createAggregateJob,publicationBatch};
}
