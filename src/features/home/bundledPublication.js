import {getSectionsDataSource,getSectionsDataSourceRuntimeStatus,SECTIONS_DATA_SOURCES} from '../../utils/sectionsDataSource.js';
import {publicationUrls} from '../../utils/publicationUrls.js';
import {rememberSectionPublication} from '../../adapters/sectionsReadingFallback.js';
import {isSupportedSectionsSnapshot} from '../../adapters/sectionsSnapshotLoader.js';
import {shareSectionRequest} from '../../services/sectionRequestSharing.js';
const bundledFlights = new Map();
const MAX_AGE=168*3600000;
// Reading fallback, not an authority override. Never report this retained copy
// as a fresh successful Cloudflare/GitHub authority publication.
export function isRetainedHomePublication(snapshot,now=Date.now()){
  const stamp=Number(snapshot?.fetchedAt);
  return isSupportedSectionsSnapshot(snapshot)&&Number.isFinite(stamp)&&stamp>0&&stamp<=now+300000&&now-stamp<MAX_AGE&&Boolean(snapshot.sections&&typeof snapshot.sections==='object'&&!Array.isArray(snapshot.sections));
}
export function canReadBundledHomePublication(){
  const source=getSectionsDataSource();
  if (source!==SECTIONS_DATA_SOURCES.CLOUDFLARE_PREVIEW) return true;
  const status=getSectionsDataSourceRuntimeStatus();
  // Waiting for a preferred authority is not a fallback decision. The
  // authority loader owns failover, including its latency budget.
  return status?.requested===source && (status.failed===true || status.fallback===true);
}
async function requestPublication(url,timeoutMs,bypassCache){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
    const response=await fetch(url,{signal:controller.signal,cache:bypassCache?'no-store':'default'});
    if(!response.ok||controller.signal.aborted)return null;
    const value=await response.json();
    if(controller.signal.aborted||!canReadBundledHomePublication()||!isRetainedHomePublication(value))return null;
    rememberSectionPublication(value,{source:'bundled'});
    return value;
  }catch{return null;}
  finally{clearTimeout(timer);}
}
export async function readBundledHomePublication(signal,timeoutMs=5000,{bypassCache=false}={}){
  if(signal?.aborted||!canReadBundledHomePublication())return null;
  const url=publicationUrls('/newsdata/sections_latest.json',{localFirst:true})[0];
  // Cache-bypassing refreshes must never silently join a cached first load.
  const key=JSON.stringify([url,timeoutMs,bypassCache]);
  const flight=shareSectionRequest(bundledFlights,key,()=>canReadBundledHomePublication()?requestPublication(url,timeoutMs,bypassCache):null);
  if(!signal)return flight;
  return new Promise(resolve=>{
    const finish=value=>{signal.removeEventListener('abort',cancel);resolve(value);};
    const cancel=()=>finish(null);
    signal.addEventListener('abort',cancel,{once:true});
    void flight.then(value=>finish(signal.aborted?null:value),()=>finish(null));
  });
}
