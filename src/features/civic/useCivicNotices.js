import {useCallback,useEffect,useMemo,useState} from 'react';
import config from '../../config/civic/cities.json';
import {createCivicLoader,civicUrls,selectCities,visibleNotices} from './civicService.js';
const defaultLoader=createCivicLoader({urls:city=>civicUrls(city,{base:import.meta.env.BASE_URL||'/'})});
const DEFAULT_LOCATIONS=['Chennai','Muscat'];
export function useCivicNotices({locations=DEFAULT_LOCATIONS,enabled=true}={},loader=defaultLoader){
 const key=JSON.stringify(Array.isArray(locations)?locations:DEFAULT_LOCATIONS);
 const cities=useMemo(()=>selectCities(config.cities,JSON.parse(key)),[key]);
 const [results,setResults]=useState({});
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
  for(const city of cities){
   // Publish each city as it settles. A slow or unavailable source in one
   // city must not delay another's notice or erase its cached snapshot.
   const finish=result=>{
    if(active)setResults(previous=>({...previous,[city.id]:{...result,request}}));
   };
   loader.load(city,{force:tick>0}).then(finish,error=>finish({
    snapshot:loader.cached(city),error:String(error),fromCache:true,
   }));
  }
  return()=>{active=false;};
 },[cities,enabled,tick,request,loader]);
 const cityResults=cities.map(city=>results[city.id]||{snapshot:loader.cached(city)});
 const items=cityResults.flatMap(r=>visibleNotices(r.snapshot,now)).sort((a,b)=>(b.priority||0)-(a.priority||0)||a.expiresAt-b.expiresAt);
 return {items,loading:enabled&&cityResults.some(r=>r.request!==request),refresh,now,supportedCities:cities.map(c=>c.name),availableCities:cities.filter((_,i)=>cityResults[i].snapshot).map(c=>c.name),errors:cityResults.filter(r=>r.error).map(r=>r.error)};

}
