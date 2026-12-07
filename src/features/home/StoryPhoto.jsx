import React,{useCallback,useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {storyPhotoCandidates,nextPhotoObservationRetry} from './relatedStoryMedia.js';
import {isStoryImageAvailable,rememberImageFailure,rememberImageSuccess,subscribeImageAvailability,imageAvailabilitySnapshot,nextImageRetry} from './storyImageResource.js';
const EMPTY=[];
export default function StoryPhoto({article,relatedReports=EMPTY,variant='editorial',eager=false}){
  // Reset session on a genuine article identity change, not unrelated render.
  return <PhotoSession key={article?.key||article?.link||article?.id||''} article={article} related={relatedReports} variant={variant} eager={eager}/>;
}
function PhotoSession({article,related,variant,eager}){
  const [decoded,setDecoded]=useState(null),[retry,setRetry]=useState(0);
  const all=useMemo(()=>storyPhotoCandidates(article,related),[article,related,retry]);
  const urlKey=JSON.stringify(all.map(candidate=>candidate.url));
  const urls=useMemo(()=>JSON.parse(urlKey),[urlKey]);
  const subscribe=useCallback(listener=>subscribeImageAvailability(urls,listener),[urls]);
  const snapshot=useCallback(()=>imageAvailabilitySnapshot(urls),[urls]);
  const revision=useSyncExternalStore(subscribe,snapshot,snapshot);
  // A browser-confirmed image stays visible, even if another request fails.
  const candidate=all.find(row=>row.url===decoded)||all.find(row=>isStoryImageAvailable(row.url));
  const loaded=Boolean(candidate&&candidate.url===decoded);
  useEffect(()=>{
    // Retry an exhausted session once, only when the tab is visible and online.
    // A changed publication also re-evaluates the real candidate URLs.
    if(candidate||retry>=1)return;
    const now=Date.now(),due=Math.min(nextImageRetry(urls,now)??Infinity,nextPhotoObservationRetry(article,related,now)??Infinity);
    if(!Number.isFinite(due))return;
    let timer;
    const arm=()=>{
      clearTimeout(timer);
      if(document.visibilityState==='hidden'||globalThis.navigator?.onLine===false)return;
      timer=setTimeout(()=>setRetry(value=>value+1),Math.max(1,due-Date.now()+5));
    };
    arm();document.addEventListener('visibilitychange',arm);globalThis.addEventListener?.('online',arm);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',arm);globalThis.removeEventListener?.('online',arm);};
  },[candidate,retry,article,related,urls,revision]);
  if(!candidate)return null;
  const {url:src,source,link,related:isRelated}=candidate;
  const failed=()=>{rememberImageFailure(src);setDecoded(value=>value===src?null:value);};
  return <figure className={'home-story-photo home-story-photo--'+variant+(loaded?' home-story-photo--loaded':'')} data-story-photo data-photo-state={loaded?'decoded':'loading'} data-photo-origin={isRelated?'related':'article'}>
    <img key={src} src={src} alt={isRelated?'Photograph from related coverage':''} width={variant==='timeline'?128:640} height={variant==='timeline'?96:360}
      loading={eager?'eager':'lazy'} fetchPriority={eager?'high':'auto'} decoding="async" referrerPolicy="strict-origin-when-cross-origin"
      onLoad={event=>{if(event.currentTarget.naturalWidth>1&&event.currentTarget.naturalHeight>1){setDecoded(src);rememberImageSuccess(src);}else failed();}} onError={failed}/>
    {loaded&&(isRelated||variant!=='timeline')&&<figcaption>{isRelated?<>Related coverage photo: <a href={link} target="_blank" rel="noopener noreferrer">{source}</a></>:'Image supplied by '+(source||'the publisher')}</figcaption>}
  </figure>;
}
