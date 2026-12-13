import {subscribePublicationPaths} from '../../utils/publicationEdition.js';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {acquireProviderArticles} from './providerArticles.js';
import {beginOperation} from '../../data/diagnosticsStore.js';
import {normalizeAcquisition} from './homeSettings.js';
import {readHomeState,readHomeMemory,writeHomeState,subscribeHomeState} from './homeStorage.js';
import {emptyArticleState,mergeArticleState,visibleArticleState,fallbackArticleState,reconcileArticleStates} from './homeArticleStore.js';

export function useProviderResource(cacheKey,mode,acquisitionKey,foreground=true){
  const priority=useRef(foreground);
  useEffect(()=>{priority.current=foreground;},[foreground]);
  const acquisition=useMemo(()=>normalizeAcquisition(JSON.parse(acquisitionKey)),[acquisitionKey]);
  const [data,setData]=useState(()=>readHomeMemory(cacheKey)||emptyArticleState());
  const dataRef=useRef(data),request=useRef(null),busy=useRef(false),pending=useRef(null);
  const [loading,setLoading]=useState(true),[now,setNow]=useState(Date.now),[warnings,setWarnings]=useState([]),[delivery,setDelivery]=useState(null);
  const retryTimer=useRef(null),retryCount=useRef(0),retryDue=useRef(false);
  const staged=useRef([]),batchTimer=useRef(null),lastWrite=useRef(null);
  const moduleId=mode==='home-timeline'?'homeTimeline':'homeNewspaper';
  const warn=useCallback(message=>setWarnings(old=>old.includes(message)?old:[...old,message]),[]);
  const flush=useCallback((publish=true)=>{
    clearTimeout(batchTimer.current);batchTimer.current=null;
    if(!staged.current.length)return;
    const rows=staged.current;staged.current=[];
    const next=mergeArticleState(dataRef.current,rows);dataRef.current=next;if(publish)setData(next);
  },[]);
  const persist=useCallback(()=>{
    const state=dataRef.current;
    if(!state.at)return Promise.resolve('memory');
    if(lastWrite.current?.state===state)return lastWrite.current.promise;
    const promise=writeHomeState(cacheKey,state,{fallback:fallbackArticleState,merge:reconcileArticleStates});
    lastWrite.current={state,promise};
    void promise.then(kind=>{if(kind!=='indexeddb'&&lastWrite.current?.promise===promise)lastWrite.current=null;},()=>{if(lastWrite.current?.promise===promise)lastWrite.current=null;});
    return promise;
  },[cacheKey]);
  const refresh=useCallback(async function refresh(force=true){
    if(!force&&busy.current)return {ok:true,joined:true};
    flush();setData(dataRef.current);if(pending.current!==null)void persist();request.current?.abort();clearTimeout(retryTimer.current);retryTimer.current=null;clearTimeout(pending.current);pending.current=null;busy.current=true;
    const controller=new AbortController();request.current=controller;
    const active=()=>request.current===controller&&!controller.signal.aborted;
    const finish=beginOperation({moduleId,scopeId:mode,operation:'home-acquisition',stage:'acquisition'});
    let received=0,warned=false,usable=false,primaryReceived=false;
    setLoading(true);setWarnings([]);
    const onWarning=message=>{warned=true;if(active())warn(message);};
    try{
      usable=await acquireProviderArticles({signal:controller.signal,force,preferences:acquisition,priority:()=>priority.current?1:0,hasRetained:visibleArticleState(dataRef.current,acquisition).length>0,onWarning,onRows:(rows,source)=>{
        if(!active())return;
        if(source?.kind==='retained-publication'&&primaryReceived)return;
        received+=rows.length;
        if(source?.kind==='published'||source?.kind==='live')primaryReceived=true;
        if(source?.kind!=='retained-publication'||!primaryReceived)setDelivery(source||null);
        for(const row of rows)staged.current.push(row);
        // First useful batch immediately, then coalesce short live-feed bursts.
        if(received===rows.length)flush();
        else if(batchTimer.current===null)batchTimer.current=setTimeout(()=>{if(active())flush();},80);
        if(pending.current===null)pending.current=setTimeout(()=>{
          pending.current=null;flush();
          void persist().then(kind=>{if(kind!=='indexeddb'&&active())onWarning(kind==='memory'?'Device cache unavailable; session reading remains available.':'Using reduced local article cache.');});
        },500);
      }});
    }catch{onWarning('Refresh failed; retained articles remain available.');}
    finally{
      if(active())flush();
      finish({outcome:!active()?'cancelled':received?(warned?'partial':'success'):warned?'failed':'empty',usable:received>0||dataRef.current.rows.length>0,delivery:primaryReceived?'primary':'retained',metrics:{outputCount:received}});
      if(active()){
        clearTimeout(pending.current);pending.current=null;
        void persist().then(kind=>{if(kind==='memory'&&active()&&dataRef.current.at)warn('Device cache unavailable; session reading remains available.');});
        busy.current=false;setLoading(false);
        retryDue.current=!primaryReceived&&acquisition.sections.length>0&&warned;
        if(primaryReceived)retryCount.current=0;
        else if(retryDue.current&&document.visibilityState==='visible'){
          const delay=Math.min(120000,10000*2**Math.min(retryCount.current++,4));
          retryTimer.current=setTimeout(()=>{retryTimer.current=null;if(document.visibilityState==='visible')void refresh(false);},delay);
        }
      }
    }
    return {ok:usable||dataRef.current.rows.length>0};
  },[acquisition,mode,moduleId,persist,warn,flush]);
  useEffect(()=>{
    let active=true;
    const hydrate=saved=>{
      if(!active||!saved)return;
      const next=reconcileArticleStates(saved,dataRef.current);
      dataRef.current=next;setData(next);
      if(next.rows.length)setDelivery(old=>old||{kind:'device-cache',fetchedAt:null});
    };
    void readHomeState(cacheKey,reconcileArticleStates).then(hydrate);
    const unsubscribe=subscribeHomeState(cacheKey,hydrate,reconcileArticleStates);
    return()=>{active=false;unsubscribe();};
  },[cacheKey]);
  useEffect(()=>{
    refresh(false);
    const online=()=>refresh(false);
    const clock=setInterval(()=>{if(document.visibilityState==='visible'){const stamp=Date.now();setNow(stamp);const next=mergeArticleState(dataRef.current,[],dataRef.current.at,stamp);if(next.rows.length!==dataRef.current.rows.length){dataRef.current=next;setData(next);void persist();}}},60000);
    const resume=()=>{if(document.visibilityState==='visible'){setNow(Date.now());if(retryDue.current||Date.now()-dataRef.current.at>=acquisition.refreshMinutes*60000)refresh(false);}};
    document.addEventListener('visibilitychange',resume);
    const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh(false);},acquisition.refreshMinutes*60000);
    window.addEventListener('online',online);
    const unsubscribe=subscribePublicationPaths(['newsdata/sections_latest.json'],()=>{if(priority.current&&document.visibilityState==='visible')void refresh(false);});
    return()=>{unsubscribe();const hadStaged=staged.current.length>0;flush(false);request.current?.abort();clearTimeout(retryTimer.current);retryTimer.current=null;busy.current=false;if(pending.current!==null||hadStaged||dataRef.current!==lastWrite.current?.state){clearTimeout(pending.current);pending.current=null;void persist();}clearInterval(timer);clearInterval(clock);document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',online);};
  },[refresh,persist,flush,acquisition.refreshMinutes]);
  const allRows=data.rows;
  const rows=useMemo(()=>visibleArticleState({rows:allRows},acquisition),[allRows,acquisition]);
  return {...data,rows,now,loading,warnings,refresh,delivery};
}
