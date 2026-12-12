import {useCallback,useEffect,useState} from 'react';
import {publicationUrls} from '../utils/publicationUrls.js';
import {readPublishedSnapshot} from '../utils/publishedSnapshotFetch.js';
import {safeGetJson,safeSetJson} from '../data/safeStorage.js';
import {isStoryFirstManifest} from '../services/insightStoryFirstPublication.js';
import rankPolicy from '../../config/insight_ranked_briefing.json';
const ROOT='/newsdata/insight_story_first/';
const MANIFEST_KEY='nw.insight.story-first.manifest.v1';
const DETAIL_KEY='nw.insight.story-first.details.v1';
let inMemory=null;
function cachedManifest(){const value=inMemory||safeGetJson(MANIFEST_KEY);return isStoryFirstManifest(value)?value:null;}
async function request(name,signal,immutable){
 let error=null;
 for(const url of publicationUrls(ROOT+name,{localFirst:true})){
  try{return await readPublishedSnapshot(await fetch(url,{signal,credentials:'omit',cache:immutable?'force-cache':'no-cache'}));}
  catch(e){if(signal.aborted)throw e;error=e;}
 }
 throw error||Error('No publication source');
}
export function useStoryFirstPublication(){
 const [state,setState]=useState(()=>({manifest:cachedManifest(),loading:!cachedManifest(),cached:Boolean(cachedManifest()),error:null}));
 const [revision,setRevision]=useState(0);
 const refresh=useCallback(()=>setRevision(r=>r+1),[]);
 useEffect(()=>{
  const controller=new AbortController();
  request('manifest.json',controller.signal,false).then(value=>{
   if(!isStoryFirstManifest(value))throw Error('Invalid story publication');
   if(controller.signal.aborted)return;
   const current=cachedManifest();
   const newest=current&&current.referenceMs>value.referenceMs?current:value;
   inMemory=newest;safeSetJson(MANIFEST_KEY,newest);
   setState({manifest:newest,loading:false,cached:newest!==value,error:null});
  }).catch(error=>{
   if(!controller.signal.aborted)setState(old=>({...old,loading:false,cached:Boolean(old.manifest),error:error.message}));
  });
  return()=>controller.abort();
 },[revision]);
 return {...state,refresh};
}
function validDetail(value,story){return Boolean(story&&value?.id===story.id&&Array.isArray(value.days)&&value.days.every(day=>typeof day.day==='string'&&Array.isArray(day.angles)&&day.angles.every(a=>typeof a.label==='string'&&Array.isArray(a.contributions)&&a.contributions.every(c=>typeof c.text==='string'&&Array.isArray(c.sources)&&c.sources.every(s=>typeof s.url==='string'&&Number.isFinite(s.publishedAt))))));}
function readCachedDetail(story){if(!story)return null;const list=safeGetJson(DETAIL_KEY,[]);const match=Array.isArray(list)?list.find(r=>r.file===story.detail):null;return validDetail(match?.value,story)?match.value:null;}
export function useStoryFirstDetail(story){
 const [state,setState]=useState(null);
 const [retryVersion,setRetryVersion]=useState(0);
 const retry=useCallback(()=>{setState(null);setRetryVersion(x=>x+1);},[]);
 const file=story?.detail,id=story?.id;
 useEffect(()=>{
  if(!file||!id)return;
  const requested={detail:file,id};
  const controller=new AbortController();
  const cached=readCachedDetail(requested);
  if(cached){Promise.resolve().then(()=>{if(!controller.signal.aborted)setState({file,value:cached,error:null});});}
  else request(file,controller.signal,true).then(value=>{
   if(!validDetail(value,requested))throw Error('Invalid story detail');
   if(controller.signal.aborted)return;
   const prior=safeGetJson(DETAIL_KEY,[]);
   const next=[{file,value},...(Array.isArray(prior)?prior.filter(row=>row.file!==file):[])].slice(0,rankPolicy.storyLimit);
   safeSetJson(DETAIL_KEY,next);
   setState({file,value,error:null});
  }).catch(error=>{if(!controller.signal.aborted)setState({file,value:null,error:error.message});});
  return()=>controller.abort();
 },[file,id,retryVersion]);
 const cached=state?.file===file?state.value:readCachedDetail(story);
 return {detail:cached,retry,error:state?.file===file?state.error:null,loading:Boolean(file&&!cached&&!(state?.file===file&&state.error))};
}
