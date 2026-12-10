import {useEffect,useMemo,useState} from 'react';
import {nextInsightExpiry,pruneInsightResult} from '../services/insightRetentionResult.js';
export function useInsightRetentionProjection(result){
 const [clock,setClock]=useState(()=>Date.now());
 const projected=useMemo(()=>pruneInsightResult(result,Math.max(clock,result?.retentionReferenceMs??clock)),[result,clock]);
 useEffect(()=>{
  const now=Date.now(),next=nextInsightExpiry(projected,projected?.retentionReferenceMs??now);
  const tick=()=>setClock(Date.now());
  const timer=Number.isFinite(next)?setTimeout(tick,Math.max(0,next-now)):null;
  if(typeof document==='undefined')return ()=>{if(timer!==null)clearTimeout(timer);};
  const resume=()=>{if(!document.hidden)tick();};
  document.addEventListener('visibilitychange',resume);
  return ()=>{if(timer!==null)clearTimeout(timer);document.removeEventListener('visibilitychange',resume);};
 },[projected]);
 return projected;
}
