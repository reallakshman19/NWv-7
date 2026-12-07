import {useLayoutEffect} from 'react';
import {beginProductionActivity} from '../data/observability/runtime.js';
// A mounted loading view owns a resource lease until its actual settled
// commit or unmount. Cleanup is idempotent under StrictMode and navigation.
export function useProductionReadiness(label,pending){
 useLayoutEffect(()=>{
   if(!pending)return;
   return beginProductionActivity(label,'content-readiness');
 },[label,pending]);
}
