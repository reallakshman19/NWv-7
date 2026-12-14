// Keep one pending invalidation while hidden, without acquiring background data.
import {subscribePublicationPaths} from './publicationEdition.js';
import {FRESHNESS_PREFERENCE_EVENT} from './freshnessPreferences.js';
export function subscribeVisiblePublicationRefresh(paths,refresh){
 let pending=false;
 const update=()=>{
  if(document.visibilityState==='hidden'){pending=true;return;}
  pending=false;refresh();
 };
 const resume=()=>{if(pending&&document.visibilityState!=='hidden')update();};
 const unsubscribe=subscribePublicationPaths(paths,update);
 window.addEventListener(FRESHNESS_PREFERENCE_EVENT,update);
 document.addEventListener('visibilitychange',resume);
 return()=>{unsubscribe();window.removeEventListener(FRESHNESS_PREFERENCE_EVENT,update);document.removeEventListener('visibilitychange',resume);};
}
