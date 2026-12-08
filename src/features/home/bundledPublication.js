import {getSectionsDataSource,getSectionsDataSourceRuntimeStatus,SECTIONS_DATA_SOURCES} from '../../utils/sectionsDataSource.js';
import {publicationUrls} from '../../utils/publicationUrls.js';
import {rememberSectionPublication} from '../../adapters/sectionsReadingFallback.js';
import {isSupportedSectionsSnapshot} from '../../adapters/sectionsSnapshotLoader.js';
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
export async function readBundledHomePublication(signal,timeoutMs=5000,{bypassCache=false}={}){
  if(signal?.aborted||!canReadBundledHomePublication())return null;
  const controller=new AbortController(),abort=()=>controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,timeoutMs);
  try{
    const url=publicationUrls('/newsdata/sections_latest.json',{localFirst:true})[0];
    const response=await fetch(url,{signal:controller.signal,cache:bypassCache?'no-store':'default'});
    if(!response.ok||controller.signal.aborted)return null;
    const value=await response.json();
        if (controller.signal.aborted || !isRetainedHomePublication(value)) return null;
    rememberSectionPublication(value,{source:'bundled'});
    return value;
  }catch{return null;}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
