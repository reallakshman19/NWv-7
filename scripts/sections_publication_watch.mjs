import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {describeSectionsObservation} from '../src/data/observability/sectionsPublicationEvidence.js';
import {RECEIPT,SNAPSHOTS} from './pages_data_release.mjs';

const path=SNAPSHOTS[0];
const hours=n=>n*3600000;
const safeDigest=x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
export function classifySectionsDelivery({live,source,run,historyObserved=false,missedSlot=null,session,now=Date.now()}) {
  const ageMs=Number.isFinite(live?.at) ? now-live.at : null;
  const result=(condition,action)=>({condition,action,ageMs,live,source:source||null,run:run||null,session:session||null});
  if (!live?.checked || !live.verified) return result('live-unverified','verify-publication');
  if (safeDigest(source?.sha256) && source.at > live.at && source.sha256!==live.sha256)
    return result('collected-not-live','republish-without-collecting');
  if (live.fresh && ageMs <= hours(4)) {
    if (session?.at < live.at && session.contentHash && live.contentHash && session.contentHash !== live.contentHash)
      return result('session-behind','refresh-reader');
    return result('healthy','none');
  }
  if (run?.conclusion==='failure' && run.startedAt > live.at) return result('collection-failed','inspect-collector');
  if (historyObserved && Number.isFinite(missedSlot) && missedSlot > live.at && missedSlot <= now)
    return result('collector-missed','use-existing-catch-up');
  return result(live.fresh?'freshness-at-risk':'snapshot-expired','check-collector-history');
}

export async function probeSectionsPublication(value,{fetcher=fetch,now=Date.now(),...observations}={}) {
  const base=new URL(value);
  if(base.protocol!=='https:' || base.username || base.password || base.search || base.hash) throw new Error('Invalid public Pages URL');
  base.pathname=base.pathname.replace(/\/?$/,'/');
  const get=async name=>{
    const url=new URL(name,base);url.searchParams.set('health_check',String(now));
    const r=await fetcher(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error('Public file unavailable: '+name);
    return Buffer.from(await r.arrayBuffer());
  };
  let live={checked:false,verified:false};
  try{
    const [payload,receiptBody]=await Promise.all([get(path),get(RECEIPT)]);
    const data=JSON.parse(payload),receipt=JSON.parse(receiptBody);
    const sha256=createHash('sha256').update(payload).digest('hex');
    live=describeSectionsObservation({data,receipt,digest:sha256,now});
  }catch{ /* Missing/unreachable is not evidence of a collector failure. */ }
  return classifySectionsDelivery({live,now,...observations});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const input=process.argv[3]?JSON.parse(await readFile(process.argv[3],'utf8')):{};
  console.log(JSON.stringify(await probeSectionsPublication(process.argv[2],input),null,2));
}
