import {useCallback,useEffect,useMemo,useState} from 'react';
import {safeGetJson,safeSetJson,safeRemove} from '../data/safeStorage.js';
import {publicationUrls} from '../utils/publicationUrls.js';
import {readPublishedSnapshot} from '../utils/publishedSnapshotFetch.js';
import {normalizeEditorialWeights,validEditorialPool,rankEditorialPool} from '../services/insightEditorialPool.js';
const key='nw.insight.editorial.weights.v1';
let memory=null;
export function useInsightEditorialPool(manifest,compatible){
 const file=manifest?.candidatePool?.file;
 const eligible=compatible&&typeof file==='string'&&/^candidates-[a-f0-9]{64}\.json$/.test(file);
 const [weights,setWeights]=useState(()=>normalizeEditorialWeights(safeGetJson(key)));
 const [state,setState]=useState(null);
 const [retry,setRetry]=useState(0);
 const apply=useCallback(value=>{const w=normalizeEditorialWeights(value);if(w){setWeights(w);safeSetJson(key,w);setRetry(n=>n+1);}},[]);
 const reset=useCallback(()=>{setWeights(null);safeRemove(key);setState(null);},[]);
 const enabled=Boolean(eligible&&weights);
 useEffect(()=>{
  if(!enabled)return;
  if(memory?.file===file&&validEditorialPool(memory.pool,manifest)){setState(memory);return;}
  const controller=new AbortController();
  (async()=>{
   let failure='Candidate publication unavailable';
   for(const url of publicationUrls('/newsdata/insight_story_first/'+file,{localFirst:true})){
    try{
     const pool=await readPublishedSnapshot(await fetch(url,{signal:controller.signal,credentials:'omit',cache:'force-cache'}),2000000,{expectedSha256:file.slice(11,-5)});
     if(!validEditorialPool(pool,manifest))throw Error('Candidate pool does not match this edition');
     if(!controller.signal.aborted){memory={file,pool};setState(memory);}return;
    }catch(e){if(controller.signal.aborted)return;failure=e.message;}
   }
   if(!controller.signal.aborted)setState({file,error:failure});
  })();
  return()=>controller.abort();
 },[enabled,file,manifest,retry]);
 const active=enabled&&state?.file===file?state:null;
 const pool=active?.pool;
 const stories=useMemo(()=>pool?rankEditorialPool(pool,weights):null,[pool,weights]);
 return {stories,requestedWeights:weights,weights:stories?weights:null,loading:enabled&&!active,error:active?.error,apply,reset};
}
