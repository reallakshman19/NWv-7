import {articleImageCandidates} from './articlePresentation.js';
// Keep failures for a short session window; a newly published URL is always
// eligible. Normal browser HTTP caching owns image bytes (no blob downloads,
// base64, localStorage or duplicated large objects).
const failures=new Map(),TTL=120000,LIMIT=400;
export function rememberImageFailure(url,now=Date.now()){
  failures.delete(url);failures.set(url,now+TTL);
  if(failures.size>LIMIT)failures.delete(failures.keys().next().value);
}
export function isStoryImageAvailable(url,now=Date.now()){

    const expiry=failures.get(url);
    if(expiry&&expiry<=now)failures.delete(url);
    return !expiry||expiry<=now;
}
export function availableStoryImages(article,now=Date.now()){
  return articleImageCandidates(article).filter(url=>isStoryImageAvailable(url,now));
}
