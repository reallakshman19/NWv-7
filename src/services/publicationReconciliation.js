import {clearPublicationClocks} from '../utils/publicationClocks.js';
import {sharedPublicationBase} from '../utils/sharedPublication.js';
import {readFreshnessPreference,FRESHNESS_PREFERENCE_EVENT} from '../utils/freshnessPreferences.js';
import {acceptPublicationEdition,clearPublicationEdition,PUBLICATION_CHANGE_EVENT} from '../utils/publicationEdition.js';
// One lightweight metadata request per visible application, never a startup dependency.
export function startPublicationReconciliation(){
  let timer=null,request=null,generation=0,stopped=false,pendingCheck=false;
  let configuredBase=sharedPublicationBase();
  function schedule(minutes){if(!stopped&&minutes)timer=setTimeout(check,minutes*60000);}
  async function check(){
    clearTimeout(timer);timer=null;
    if(stopped)return;
    if(request){pendingCheck=true;return;}
    const base=sharedPublicationBase(),minutes=readFreshnessPreference().manifestMinutes;
    if(!base||!minutes||document.visibilityState==='hidden'||navigator.onLine===false)return;
    const owner=new AbortController(),epoch=generation;request=owner;
    const timeout=setTimeout(()=>owner.abort(),10000);
    try{
      const response=await fetch(new URL('publication-manifest.json',base),{signal:owner.signal,cache:'no-store',credentials:'omit'});
      if(!response.ok)throw Error('publication manifest unavailable');
      const edition=await response.json();
      if(stopped||epoch!==generation||owner.signal.aborted)return;
      const paths=acceptPublicationEdition(base,edition,Date.now()+minutes*120000);
      if(paths?.length)window.dispatchEvent(new CustomEvent(PUBLICATION_CHANGE_EVENT,{detail:{paths,revision:edition.revision}}));
    }catch{/* Existing individual publication paths remain usable. */}
    finally{
      clearTimeout(timeout);
      if(request===owner){request=null;if(epoch===generation){if(pendingCheck){pendingCheck=false;void check();}else schedule(minutes);}}
    }
  }
  function restart(){
    generation++;pendingCheck=false;
    const nextBase=sharedPublicationBase();
    if(nextBase!==configuredBase||!readFreshnessPreference().manifestMinutes){clearPublicationEdition();clearPublicationClocks();}
    configuredBase=nextBase;
    request?.abort();request=null;clearTimeout(timer);timer=null;void check();
  }
  const resume=()=>{if(document.visibilityState==='visible')void check();else{clearTimeout(timer);timer=null;}};
  timer=setTimeout(check,0);
  window.addEventListener(FRESHNESS_PREFERENCE_EVENT,restart);
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  return ()=>{stopped=true;generation++;clearTimeout(timer);request?.abort();window.removeEventListener(FRESHNESS_PREFERENCE_EVENT,restart);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
}
