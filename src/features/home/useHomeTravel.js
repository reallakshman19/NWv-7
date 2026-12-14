import {markPublicationValueApplied} from '../../utils/publicationClocks.js';
import {subscribeVisiblePublicationRefresh} from '../../utils/visiblePublicationRefresh.js';
import {useEffect,useMemo,useState} from 'react';
import {getTravelLocationProfile} from '../../services/travelLocationProfile.js';
import {fetchTravelNewsPayload} from '../../services/travelNewsIngestion.js';
import {normalizeProviderRows,mergeProviderRows} from './providerArticles.js';
export function useHomeTravel(settings,city,rows){
  const savedCity=settings?.travelLocation?.city,enabled=settings?.travelLocation?.enabled,prioritizeStories=settings?.travelLocation?.prioritizeStories,firstCity=settings?.weather?.cities?.[0];
  const profile=useMemo(()=>getTravelLocationProfile({travelLocation:{city:savedCity,enabled,prioritizeStories},weather:{activeCity:city,cities:[firstCity]}},{activeWeatherCity:city}),[savedCity,enabled,prioritizeStories,city,firstCity]);
  const [payload,setPayload]=useState(null);
  useEffect(()=>{
    if(!profile?.prioritizeStories)return undefined;
    let request=null,active=true;
    const load=(supersede=false)=>{
      if(document.visibilityState==='hidden'||(request&&!supersede))return;
      if(supersede)request?.abort();
      const controller=new AbortController();request=controller;
      fetchTravelNewsPayload({profile,signal:controller.signal}).then(value=>{if(active&&!controller.signal.aborted)setPayload(value);}).catch(()=>{}).finally(()=>{if(request===controller)request=null;});
    };
    const resume=()=>load();load();const timer=setInterval(resume,5*60000);document.addEventListener('visibilitychange',resume);
    const unsubscribe=subscribeVisiblePublicationRefresh(['data/travel-local-'+profile.key+'.json'],()=>load(true));
    return()=>{unsubscribe();active=false;request?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',resume);};
  },[profile]);
  useEffect(()=>{if(profile?.key===payload?.locationKey)markPublicationValueApplied(payload);},[profile,payload]);
  const localRows=useMemo(()=>{
    const additional=profile?.prioritizeStories&&payload?.locationKey===profile.key?normalizeProviderRows(payload.stories,'travelLocal'):[];
    return additional.length?mergeProviderRows(rows,additional):rows;
  },[rows,profile,payload]);
  return {profile,localRows};
}
