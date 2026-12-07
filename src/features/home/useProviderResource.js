import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {acquireProviderArticles} from './providerArticles.js';
import {beginOperation} from '../../data/diagnosticsStore.js';
import {normalizeAcquisition} from './homeSettings.js';
import {readHomeState,readHomeMemory,writeHomeState} from './homeStorage.js';
import {emptyArticleState,normalizeArticleState,mergeArticleState,visibleArticleState,fallbackArticleState} from './homeArticleStore.js';

export function useProviderResource(cacheKey,mode,acquisitionKey){
  const acquisition=useMemo(()=>normalizeAcquisition(JSON.parse(acquisitionKey)),[acquisitionKey]);
  const [data,setData]=useState(()=>readHomeMemory(cacheKey)||emptyArticleState());
  const dataRef=useRef(data),request=useRef(null),busy=useRef(false),pending=useRef(null);
  const [loading,setLoading]=useState(false),[now,setNow]=useState(Date.now),[warnings,setWarnings]=useState([]);
  const moduleId=mode==='home-timeline'?'homeTimeline':'homeNewspaper';
  const warn=useCallback(message=>setWarnings(old=>old.includes(message)?old:[...old,message]),[]);
  const persist=useCallback(()=>{
    const state=dataRef.current;
    if(!state.at)return Promise.resolve('memory');
    return writeHomeState(cacheKey,state,{fallback:fallbackArticleState(state)});
  },[cacheKey]);
  const refresh=useCallback(async(force=true)=>{
    if(!force&&busy.current)return {ok:true,joined:true};
    request.current?.abort();busy.current=true;
    const controller=new AbortController();request.current=controller;
    const active=()=>request.current===controller&&!controller.signal.aborted;
    const finish=beginOperation({moduleId,scopeId:mode,operation:'home-acquisition',stage:'acquisition'});
    let received=0,warned=false,usable=false;
    setLoading(true);setWarnings([]);
    const onWarning=message=>{warned=true;if(active())warn(message);};
    try{
      usable=await acquireProviderArticles({signal:controller.signal,force,preferences:acquisition,onWarning,onRows:rows=>{
        if(!active())return;
        received+=rows.length;
        const next=mergeArticleState(dataRef.current,rows);dataRef.current=next;setData(next);
        if(pending.current===null)pending.current=setTimeout(()=>{
          pending.current=null;
          void persist().then(kind=>{if(kind!=='indexeddb'&&active())onWarning(kind==='memory'?'Device cache unavailable; session reading remains available.':'Using reduced local article cache.');});
        },500);
      }});
    }catch{onWarning('Refresh failed; retained articles remain available.');}
    finally{
      finish({outcome:!active()?'cancelled':received?(warned?'partial':'success'):warned?'failed':'empty',usable:received>0||dataRef.current.rows.length>0,delivery:received?'primary':'retained',metrics:{outputCount:received}});
      if(active()){
        clearTimeout(pending.current);pending.current=null;
        void persist().then(kind=>{if(kind==='memory'&&active()&&dataRef.current.at)warn('Device cache unavailable; session reading remains available.');});
        busy.current=false;setLoading(false);
      }
    }
    return {ok:usable||dataRef.current.rows.length>0};
  },[acquisition,mode,moduleId,persist,warn]);
  useEffect(()=>{
    let active=true;
    void readHomeState(cacheKey).then(saved=>{
      if(!active||!saved)return;
      const cached=normalizeArticleState(saved);
      const next=mergeArticleState(cached,dataRef.current.rows,dataRef.current.at);
      dataRef.current=next;setData(next);
    });
    return()=>{active=false;};
  },[cacheKey]);
  useEffect(()=>{
    refresh(false);
    const online=()=>refresh(false);
    const clock=setInterval(()=>{if(document.visibilityState==='visible')setNow(Date.now());},60000);
    const resume=()=>{if(document.visibilityState==='visible'){setNow(Date.now());if(Date.now()-dataRef.current.at>=acquisition.refreshMinutes*60000)refresh(false);}};
    document.addEventListener('visibilitychange',resume);
    const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh(false);},acquisition.refreshMinutes*60000);
    window.addEventListener('online',online);
    return()=>{request.current?.abort();busy.current=false;if(pending.current!==null){clearTimeout(pending.current);pending.current=null;void persist();}clearInterval(timer);clearInterval(clock);document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',online);};
  },[refresh,persist,acquisition.refreshMinutes]);
  const rows=useMemo(()=>visibleArticleState(data,acquisition),[data,acquisition]);
  return {...data,rows,now,loading,warnings,refresh};
}
