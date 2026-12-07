import {projectOperation,assembleProjection} from './projection.js';
// A replacement lifecycle row invalidates only that operation. Clock-based
// freshness remains bounded by the refresh interval. No main-thread compute.
export function createProjectionCache({clock=Date.now,freshnessMs=60000}={}){
 const cache=new Map();
 function project(states,force=false){
   const now=clock(),operations=[];
   for(const [key,row] of states){
     let old=cache.get(key);
     if(force||!old||old.row!==row||now-old.at>=freshnessMs){old={row,at:now,value:projectOperation(row,now)};cache.set(key,old);}
     operations.push(old.value);
   }
   for(const key of cache.keys())if(!states.has(key))cache.delete(key);
   return assembleProjection(operations,now);
 }
 return {project,clear:()=>cache.clear()};
}
