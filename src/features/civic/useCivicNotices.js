import {markPublicationValueApplied} from '../../utils/publicationClocks.js';
import {subscribeVisiblePublicationRefresh} from '../../utils/visiblePublicationRefresh.js';
import {useCallback,useEffect,useState} from 'react';
import {civicFreshness} from './civicFreshness.js';
import config from '../../config/civic/cities.json';
import {createCivicLoader,civicUrls,selectCities,visibleNotices} from './civicService.js';
const defaultLoader=createCivicLoader({urls:city=>civicUrls(city,{base:import.meta.env.BASE_URL||'/'})});
const DEFAULT_LOCATIONS=['Chennai','Muscat'];
export function loadCivicPublicationById(id,options){
 const [city]=selectCities(config.cities,[id]);
 return city?defaultLoader.load(city,options):Promise.resolve(null);
}
export function useCivicNotices({locations=DEFAULT_LOCATIONS,enabled=true}={},loader=defaultLoader){
 const key=JSON.stringify(Array.isArray(locations)?locations:DEFAULT_LOCATIONS);
 const cities=selectCities(config.cities,JSON.parse(key));
 const [results,setResults]=useState({});
 const [tick,setTick]=useState(0),[now,setNow]=useState(()=>Date.now());
 const request=key+'|'+tick;
 const refresh=useCallback(()=>setTick(x=>x+1),[]);
 useEffect(()=>{
  if(!enabled)return;
  const timer=setInterval(()=>setNow(Date.now()),60000),poll=setInterval(()=>{if(document.visibilityState!=='hidden')refresh();},5*60000);
  const unsubscribe=subscribeVisiblePublicationRefresh(selectCities(config.cities,JSON.parse(key)).map(city=>'data/civic/'+city.id+'.json'),refresh);
  return()=>{unsubscribe();clearInterval(timer);clearInterval(poll);};
 },[enabled,refresh,key]);
 useEffect(()=>{
  if(!enabled)return;
  let active=true;
  for(const city of selectCities(config.cities,JSON.parse(key))){
   // Publish each city as it settles. A slow or unavailable source in one
   // city must not delay another's notice or erase its cached snapshot.
   const finish=result=>{
    if(active){setNow(Date.now());setResults(previous=>({...previous,[city.id]:{...result,request}}));}
   };
   loader.load(city,{force:tick>0}).then(finish,error=>finish({
    snapshot:loader.cached(city),error:String(error),fromCache:true,
   }));
  }
  return()=>{active=false;};
 },[key,enabled,tick,request,loader]);
 useEffect(()=>{if(enabled)for(const city of selectCities(config.cities,JSON.parse(key)))markPublicationValueApplied(results[city.id]?.snapshot);},[enabled,results,key]);
 const cityResults=cities.map(city=>results[city.id]||{snapshot:loader.cached(city)});
 const items=cityResults.flatMap(r=>visibleNotices(r.snapshot,now)).sort((a,b)=>(b.priority||0)-(a.priority||0)||a.expiresAt-b.expiresAt);
 const coverage=cities.map((city,i)=>civicFreshness({id:city.id,name:city.name,timezone:city.timezone},cityResults[i],now,enabled&&cityResults[i].request!==request));
 const plannerUpdates=enabled?cityResults.flatMap(r=>(r.snapshot?.plannerUpdates||[]).filter(u=>u.updatedAt>=now-7*86400000)):[];
 return {items,plannerUpdates,coverage,scopeIds:cities.map(c=>c.id),loading:enabled&&cityResults.some(r=>r.request!==request),refresh,now,supportedCities:cities.map(c=>c.name),availableCities:cities.filter((_,i)=>cityResults[i].snapshot).map(c=>c.name),errors:cityResults.filter(r=>r.error).map(r=>r.error)};

}
