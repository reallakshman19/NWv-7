import {useCallback,useEffect,useMemo,useState} from 'react';
import config from '../../config/civic/cities.json';
import {createCivicLoader,civicUrls,selectCities,visibleNotices} from './civicService.js';
const loader=createCivicLoader({urls:city=>civicUrls(city,{base:import.meta.env.BASE_URL||'/'})});
const DEFAULT_LOCATIONS=['Chennai','Muscat'];
export function useCivicNotices({locations=DEFAULT_LOCATIONS,enabled=true}={}){
 const key=JSON.stringify(Array.isArray(locations)?locations:DEFAULT_LOCATIONS),cities=useMemo(()=>selectCities(config.cities,JSON.parse(key)),[key]);
 const [state,setState]=useState({results:{},loading:false});
 const [tick,setTick]=useState(0),[now,setNow]=useState(()=>Date.now());
 useEffect(()=>{if(!enabled)return;const t=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(t);},[enabled]);
 useEffect(()=>{
  if(!enabled)return;
  let active=true;
  const cached=Object.fromEntries(cities.map(c=>[c.id,{snapshot:loader.cached(c),fromCache:true,error:null}]));
  setState({results:cached,loading:true});
  Promise.all(cities.map(async city=>[city.id,await loader.load(city,{force:tick>0})])).then(rows=>{if(active)setState({results:Object.fromEntries(rows),loading:false});});
  return()=>{active=false;};
 },[cities,enabled,tick]);
 const refresh=useCallback(()=>setTick(x=>x+1),[]);
 useEffect(()=>{if(!enabled)return;const t=setInterval(refresh,5*60000);return()=>clearInterval(t);},[enabled,refresh]);
 const results=cities.map(c=>state.results[c.id]).filter(Boolean);
 const items=results.flatMap(r=>visibleNotices(r.snapshot,now)).sort((a,b)=>(b.priority||0)-(a.priority||0)||a.expiresAt-b.expiresAt);
 return {items,loading:enabled&&state.loading,refresh,now,supportedCities:cities.map(c=>c.name),availableCities:cities.filter(c=>state.results[c.id]?.snapshot).map(c=>c.name),errors:results.filter(r=>r.error).map(r=>r.error)};
}
