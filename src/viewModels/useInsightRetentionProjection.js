import {useEffect,useMemo,useState} from 'react';
import {nextInsightExpiry,pruneInsightResult} from '../services/insightRetentionResult.js';
export function useInsightRetentionProjection(result){
 const [clock,setClock]=useState(()=>Date.now());
 const projected=useMemo(()=>pruneInsightResult(result,Math.max(clock,result?.retentionReferenceMs??clock)),[result,clock]);
 useEffect(()=>{
  const now=Date.now(),next=nextInsightExpiry(projected,projected?.retentionReferenceMs??now);
  const reference=Math.max(now,projected?.retentionReferenceMs??now);
  // A backward wall-clock adjustment cannot restore already expired evidence.
  const tick=()=>setClock(prior=>Math.max(prior,reference,Date.now()));
  const expire=()=>setClock(prior=>Math.max(prior,reference,next,Date.now()));
  const timer=Number.isFinite(next)?setTimeout(expire,Math.max(0,next-reference)):null;
  if(typeof document==='undefined')return ()=>{if(timer!==null)clearTimeout(timer);};
  const resume=()=>{if(!document.hidden)tick();};
  document.addEventListener('visibilitychange',resume);
  return ()=>{if(timer!==null)clearTimeout(timer);document.removeEventListener('visibilitychange',resume);};
 },[projected]);
 return projected;
}
