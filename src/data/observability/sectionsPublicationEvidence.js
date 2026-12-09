import {sharedPublicationBase} from '../../utils/sharedPublication.js';
import {publicationUrls} from '../../utils/publicationUrls.js';
import {classifySectionsSnapshotAuthority,isAuthorityStoryUsable} from '../../adapters/sectionsSnapshotAuthority.js';
const path='newsdata/sections_latest.json';
const digestPattern=/^[a-f0-9]{64}$/;

export function describeSectionsObservation({data,receipt,digest,now=Date.now()}) {
  const at=Number(data?.fetchedAt);
  const valid=classifySectionsSnapshotAuthority(data,now).valid;
  return {checked:true,verified:receipt?.version===1&&digestPattern.test(digest||'')&&receipt?.snapshots?.[path]===digest,
    at:Number.isFinite(at)&&at>0?at:null,sha256:digest,
    contentHash:typeof data?.contentHash==='string'&&/^[a-f0-9]{8,64}$/.test(data.contentHash)?data.contentHash:null,
    fresh:valid&&['topStories','world'].every(lane=>Array.isArray(data.sections?.[lane])&&data.sections[lane].some(row=>isAuthorityStoryUsable(row,lane,now))),
    counts:Object.fromEntries(['topStories','world'].map(lane=>[lane,Array.isArray(data?.sections?.[lane])?data.sections[lane].length:0]))};
}
export async function readCurrentSectionsDelivery(options={}) {
  const signal=options.signal||AbortSignal.timeout(10000), now=Date.now();
  const read=async file=>{
    const root=sharedPublicationBase();
    const location=root?new URL(file,root).href:publicationUrls(file,{localFirst:true})[0];
    // The relative Vite base follows the deployed document, including a Pages project mount.
    const url=new URL(location,window.location.href);
    url.searchParams.set('health_check',String(now));
    const r=await fetch(url,{signal,cache:'no-store',redirect:'error'});
    if(!r.ok) throw new Error('Public snapshot evidence unavailable');
    return r;
  };
  try {
    const [dataResponse,receiptResponse]=await Promise.all([read(path),read('pages-data-receipt.json')]);
    const [bytes,receipt]=await Promise.all([dataResponse.arrayBuffer(),receiptResponse.json()]);
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
    return {...describeSectionsObservation({data:JSON.parse(new TextDecoder().decode(bytes)),receipt,digest,now}),publicationRoute:sharedPublicationBase()?'shared':'bundled'};
  } catch {return {checked:true,verified:false};}
}
