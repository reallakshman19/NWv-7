import {articleImageCandidates} from './articlePresentation.js';
// Only small delivery metadata is shared; browser HTTP caching owns the
// image bytes. Never proxy a blocked publisher or synthesize an image.
const failures=new Map(),listeners=new Map(),TTL=120000,LIMIT=400;
function notify(url){for(const listener of listeners.get(url)||[]){try{listener();}catch{/* another card cannot prevent recovery */}}}
export function rememberImageFailure(url,now=Date.now()){
  if(!url)return;
  failures.delete(url);failures.set(url,now+TTL);
  if(failures.size>LIMIT){const old=failures.keys().next().value;failures.delete(old);notify(old);}
  notify(url);
}
export function rememberImageSuccess(url){if(failures.delete(url))notify(url);}
export function imageFailureUntil(url){return failures.get(url)||0;}
export function isStoryImageAvailable(url,now=Date.now()){return imageFailureUntil(url)<=now;}
export function imageAvailabilitySnapshot(urls){return urls.map(url=>imageFailureUntil(url)).join('|');}
export function subscribeImageAvailability(urls,listener){
  const unique=[...new Set(urls)];
  for(const url of unique){if(!listeners.has(url))listeners.set(url,new Set());listeners.get(url).add(listener);}
  return()=>{for(const url of unique){const set=listeners.get(url);set?.delete(listener);if(!set?.size)listeners.delete(url);}};
}
export function nextImageRetry(urls,now=Date.now()){
  let next=Infinity;
  for(const url of urls){const until=imageFailureUntil(url);if(until>now)next=Math.min(next,until);}
  return Number.isFinite(next)?next:null;
}
export function availableStoryImages(article,now=Date.now()){
  return articleImageCandidates(article,now).filter(url=>isStoryImageAvailable(url,now));
}
