import React,{useState} from 'react';
import {articleImageCandidates} from './articlePresentation.js';
import {availableStoryImages,rememberImageFailure} from './storyImageResource.js';
// Image requests are browser-native and independently recoverable. Each
// alternative is supplied by the same publisher report, never a stock image.
function PhotoAttempt({article,variant,eager}){
  const [candidates]=useState(()=>availableStoryImages(article));
  const [attempt,setAttempt]=useState(0),[loaded,setLoaded]=useState(false);
  const src=candidates[attempt];
  if(!src)return null;
  const failed=()=>{rememberImageFailure(src);setLoaded(false);setAttempt(i=>i+1);};
  return <figure className={'home-story-photo home-story-photo--'+variant+(loaded?' home-story-photo--loaded':'')} data-story-photo data-photo-state={loaded?'decoded':'loading'}>
    <img key={src} src={src} alt="" width={variant==='timeline'?128:640} height={variant==='timeline'?96:360}
      loading={eager?'eager':'lazy'} fetchPriority={eager?'high':'auto'} decoding="async" referrerPolicy="strict-origin-when-cross-origin"
      onLoad={event=>{if(event.currentTarget.naturalWidth>1&&event.currentTarget.naturalHeight>1)setLoaded(true);else failed();}} onError={failed}/>
    {variant!=='timeline'&&loaded&&<figcaption>Image supplied by {article.source||'the publisher'}</figcaption>}
  </figure>;
}
export default function StoryPhoto({article,variant='editorial',eager=false}){
  const urls=articleImageCandidates(article);
  if(!urls.length)return null;
  return <PhotoAttempt key={urls.join('|')} article={article} variant={variant} eager={eager}/>;
}
