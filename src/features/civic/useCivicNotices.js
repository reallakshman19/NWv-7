import {useCallback,useEffect,useMemo,useState} from 'react';
import config from '../../config/civic/cities.json';
import {createCivicLoader,civicUrls,selectCities,visibleNotices} from './civicService.js';
const loader=createCivicLoader({urls:city=>civicUrls(city,{base:import.meta.env.BASE_URL||'/'})});
const DEFAULT_LOCATIONS=['Chennai','Muscat'];
export function useCivicNotices({locations=DEFAULT_LOCATIONS,enabled=true}={}){
 const key=JSON.stringify(Array.isArray(locations)?locations:DEFAULT_LOCATIONS);
 const cities=useMemo(()=>selectCities(config.cities,JSON.parse(key)),[key]);
 const [state,setState]=useState(()=>({results:Object.fromEntries(cities.map(c=>[c.id,{snapshot:loader.cached(c),error:null,fromCache:true}])),completed:null}));
 const [tick,setTick]=useState(0),[now,setNow]=useState(()=>Date.now());
 const request=key+'|'+tick;
 const refresh=useCallback(()=>setTick(x=>x+1),[]);
 useEffect(()=>{
  if(!enabled)return;
  const timer=setInterval(()=>setNow(Date.now()),60000),poll=setInterval(refresh,5*60000);
  return()=>{clearInterval(timer);clearInterval(poll);};
 },[enabled,refresh]);
 useEffect(()=>{
  if(!enabled)return;
  let active=true;
  Promise.all(cities.map(async city=>{
   try{return [city.id,await loader.load(city,{force:tick>0})];}
   catch(error){return [city.id,{snapshot:loader.cached(city),error:String(error),fromCache:true}];}
  })).then(rows=>{if(active)setState({results:Object.fromEntries(rows),completed:request});});
  return()=>{active=false;};
 },[cities,enabled,tick,request]);
 const results=cities.map(c=>state.results[c.id]).filter(Boolean);
 const items=results.flatMap(r=>visibleNotices(r.snapshot,now)).sort((a,b)=>(b.priority||0)-(a.priority||0)||a.expiresAt-b.expiresAt);
 return {items,loading:enabled&&state.completed!==request,refresh,now,supportedCities:cities.map(c=>c.name),availableCities:cities.filter(c=>state.results[c.id]?.snapshot).map(c=>c.name),errors:results.filter(r=>r.error).map(r=>r.error)};
}
