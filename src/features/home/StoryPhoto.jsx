import React,{useState} from 'react';
import {storyPhotoCandidates} from './relatedStoryMedia.js';
import {isStoryImageAvailable,rememberImageFailure} from './storyImageResource.js';
// No network probe or proxy on the reading path. Keep provenance attached
// to each candidate, including an explicitly labelled related-report photo.
function PhotoAttempt({candidates,variant,eager}){
  const [attempt,setAttempt]=useState(0),[loaded,setLoaded]=useState(false);
  const candidate=candidates[attempt];
  if(!candidate)return null;
  const {url:src,source,link,related}=candidate;
  const failed=()=>{rememberImageFailure(src);setLoaded(false);setAttempt(i=>{let next=i+1;while(next<candidates.length&&!isStoryImageAvailable(candidates[next].url))next++;return next;});};
  return <figure className={'home-story-photo home-story-photo--'+variant+(loaded?' home-story-photo--loaded':'')} data-story-photo data-photo-state={loaded?'decoded':'loading'} data-photo-origin={related?'related':'article'}>
    <img key={src} src={src} alt={related?'Photograph from related coverage':''} width={variant==='timeline'?128:640} height={variant==='timeline'?96:360}
      loading={eager?'eager':'lazy'} fetchPriority={eager?'high':'auto'} decoding="async" referrerPolicy="strict-origin-when-cross-origin"
      onLoad={event=>{if(event.currentTarget.naturalWidth>1&&event.currentTarget.naturalHeight>1)setLoaded(true);else failed();}} onError={failed}/>
    {loaded&&(related||variant!=='timeline')&&<figcaption>{related?<>Related coverage photo: <a href={link} target="_blank" rel="noopener noreferrer">{source}</a></>:'Image supplied by '+(source||'the publisher')}</figcaption>}
  </figure>;
}
const EMPTY=[];
export default function StoryPhoto({article,relatedReports=EMPTY,variant='editorial',eager=false}){
  const all=storyPhotoCandidates(article,relatedReports);
  if(!all.length)return null;
  return <PhotoSession key={JSON.stringify(all)} all={all} variant={variant} eager={eager}/>;
}
function PhotoSession({all,variant,eager}){
  const [candidates]=useState(()=>all.filter(candidate=>isStoryImageAvailable(candidate.url)));
  if(!candidates.length)return null;
  return <PhotoAttempt candidates={candidates} variant={variant} eager={eager}/>;
}
