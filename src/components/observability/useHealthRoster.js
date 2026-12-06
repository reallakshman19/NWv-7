import {useEffect,useRef} from 'react';
import {scopeRoster} from '../../data/observability/scopeRoster.js';
export function useHealthRoster(moduleId,ids){
 const token=useRef(null);
 const signature=JSON.stringify([...new Set(ids.filter(Boolean))].sort());
 useEffect(()=>{
  const owner={};token.current=owner;
  scopeRoster.update(moduleId,JSON.parse(signature),owner);
 },[moduleId,signature]);
 useEffect(()=>()=>scopeRoster.release(moduleId,token.current),[moduleId]);
}
