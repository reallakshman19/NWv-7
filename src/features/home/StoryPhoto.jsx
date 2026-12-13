import React,{useCallback,useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {storyPhotoCandidates,nextPhotoObservationRetry} from './relatedStoryMedia.js';
import {isStoryImageAvailable,rememberImageFailure,rememberImageSuccess,subscribeImageAvailability,imageAvailabilitySnapshot,nextImageRetry} from './storyImageResource.js';
const EMPTY=[];
export default function StoryPhoto({article,relatedReports=EMPTY,variant='editorial',eager=false,decodeBeforeReveal=false}){
  // Reset session on a genuine article identity change, not unrelated render.
  return <PhotoSession key={JSON.stringify([article?.key||article?.link||article?.id||'',article?.contentObservedAt||article?.observedAt||null])} article={article} related={relatedReports} variant={variant} eager={eager} decodeBeforeReveal={decodeBeforeReveal}/>;
}
function PhotoSession({article,related,variant,eager,decodeBeforeReveal}){
  const [decoded,setDecoded]=useState(null),[retryAt,setRetryAt]=useState(null),[dimensions,setDimensions]=useState(null);
  const all=useMemo(()=>storyPhotoCandidates(article,related,retryAt??undefined),[article,related,retryAt]);
  const urlKey=JSON.stringify(all.map(candidate=>candidate.url));
  const urls=useMemo(()=>JSON.parse(urlKey),[urlKey]);
  const subscribe=useCallback(listener=>subscribeImageAvailability(urls,listener),[urls]);
  const snapshot=useCallback(()=>imageAvailabilitySnapshot(urls),[urls]);
  const revision=useSyncExternalStore(subscribe,snapshot,snapshot);
  // A browser-confirmed image stays visible, even if another request fails.
  const candidate=all.find(row=>row.url===decoded)||all.find(row=>isStoryImageAvailable(row.url));
  const loaded=Boolean(candidate&&candidate.url===decoded);
  const insight=variant.startsWith('insight-');
  const shape=insight&&loaded&&dimensions?.url===candidate.url?(dimensions.height>dimensions.width?'portrait':'landscape'):undefined;
  useEffect(()=>{
    // Retry an exhausted session once, only when the tab is visible and online.
    // A changed publication also re-evaluates the real candidate URLs.
    if(candidate||retryAt!==null)return;
    const now=Date.now(),due=Math.min(nextImageRetry(urls,now)??Infinity,nextPhotoObservationRetry(article,related,now)??Infinity);
    if(!Number.isFinite(due))return;
    let timer;
    const arm=()=>{
      clearTimeout(timer);
      if(document.visibilityState==='hidden'||globalThis.navigator?.onLine===false)return;
      timer=setTimeout(()=>setRetryAt(Date.now()),Math.max(1,due-Date.now()+5));
    };
    arm();document.addEventListener('visibilitychange',arm);globalThis.addEventListener?.('online',arm);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',arm);globalThis.removeEventListener?.('online',arm);};
  },[candidate,retryAt,article,related,urls,revision]);
  if(!candidate)return null;
  const {url:src,source,link,related:isRelated}=candidate;
  const failed=()=>{rememberImageFailure(src);setDecoded(value=>value===src?null:value);};
  const onPhotoLoad=event=>{
    const image=event.currentTarget;
    const stillCurrent=()=>image.isConnected&&image.getAttribute('src')===src;
    const reveal=()=>{
      if(!stillCurrent())return;
      if(image.naturalWidth<=1||image.naturalHeight<=1){failed();return;}
      if(insight)setDimensions({url:src,width:image.naturalWidth,height:image.naturalHeight});
      setDecoded(src);rememberImageSuccess(src);
    };
    if(decodeBeforeReveal&&typeof image.decode==='function'){
      image.decode().then(reveal,()=>{if(stillCurrent())failed();});
    }else reveal();
  };
  const actualVariant=insight&&(variant==='insight-feature'||variant==='insight-portrait')&&shape?'insight-'+(shape==='portrait'?'portrait':'feature'):variant;
  const relatedCredit=isRelated||(insight&&article?.imageRelatedCoverage===true);
  return <figure className={'home-story-photo home-story-photo--'+actualVariant+(loaded?' home-story-photo--loaded':'')} data-story-photo data-photo-state={loaded?'decoded':'loading'} data-photo-origin={relatedCredit?'related':'article'} data-photo-shape={shape}>
    <img key={src} src={src} alt={relatedCredit?'Photograph from related coverage':''} width={variant==='timeline'?128:640} height={variant==='timeline'?96:360}
      loading={eager?'eager':'lazy'} fetchPriority={eager?'high':'auto'} decoding="async" referrerPolicy="strict-origin-when-cross-origin"
      onLoad={onPhotoLoad} onError={failed}/>
    {loaded&&(insight
      ? <figcaption className="ib-photo-credit">
          {link?<a href={link} target="_blank" rel="noopener noreferrer" aria-label={(relatedCredit?'Related coverage photo: ':'Image source: ')+(source||'the publisher')} title={(relatedCredit?'Related coverage photo: ':'Image source: ')+(source||'the publisher')}><span aria-hidden="true">ⓘ</span></a>
          :<span role="img" aria-label={(relatedCredit?'Related coverage photo: ':'Image source: ')+(source||'the publisher')} title={(relatedCredit?'Related coverage photo: ':'Image source: ')+(source||'the publisher')}>ⓘ</span>}
        </figcaption>
      : (relatedCredit||variant!=='timeline')&&<figcaption>{relatedCredit?<>Related coverage photo: <a href={link} target="_blank" rel="noopener noreferrer">{source}</a></>:'Image supplied by '+(source||'the publisher')}</figcaption>)}
  </figure>;
}
