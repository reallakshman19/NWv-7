import {sharedPublicationBase} from '../../utils/sharedPublication.js';
import {validatePublicationEdition} from '../../utils/publicationEdition.js';
import {readPublishedSnapshot} from '../../utils/publishedSnapshotFetch.js';
import {publicationUrls} from '../../utils/publicationUrls.js';
import {classifySectionsSnapshotAuthority,isAuthorityStoryUsable} from '../../adapters/sectionsSnapshotAuthority.js';
const path='newsdata/sections_latest.json';
const digestPattern=/^[a-f0-9]{64}$/;
const hex=bytes=>[...new Uint8Array(bytes)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
export async function gitBlobIdentity(bytes){
 const header=new TextEncoder().encode('blob '+bytes.byteLength+'\0');
 const packet=new Uint8Array(header.length+bytes.byteLength);packet.set(header);packet.set(new Uint8Array(bytes),header.length);
 return hex(await crypto.subtle.digest('SHA-1',packet));
}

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
  // Independent delivery uses Git blob receipts instead of Pages build receipts.
  const root=sharedPublicationBase();
  if(root){
    try{
      const manifest=await readPublishedSnapshot(await read('publication-manifest.json'));
      if(!validatePublicationEdition(manifest)||!manifest.files[path])throw Error('Git edition receipt missing');
      const pinned=new URL('edition/'+manifest.revision+'/'+path,root);
      const response=await fetch(pinned,{signal,cache:'no-store',redirect:'error',credentials:'omit'});
      if(!response.ok)throw Error('Pinned publication unavailable');
      const bytes=await response.arrayBuffer(),expected=manifest.files[path];
      const verified=bytes.byteLength===expected.size&&await gitBlobIdentity(bytes)===expected.blob;
      const digest=hex(await crypto.subtle.digest('SHA-256',bytes));
      const data=JSON.parse(new TextDecoder().decode(bytes));
      return {...describeSectionsObservation({data,receipt:null,digest,now}),verified,publicationRoute:'shared',
        receiptType:'git-blob',editionCommittedAt:manifest.committedAt,deliveryObservedAt:Date.now()};
    }catch{/* Older shared hosts still expose the original Pages receipt. */}
  }
  try {
    const [dataResponse,receiptResponse]=await Promise.all([read(path),read('pages-data-receipt.json')]);
    const [bytes,receipt]=await Promise.all([dataResponse.arrayBuffer(),receiptResponse.json()]);
    const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
    return {...describeSectionsObservation({data:JSON.parse(new TextDecoder().decode(bytes)),receipt,digest,now}),publicationRoute:sharedPublicationBase()?'shared':'bundled'};
  } catch {return {checked:true,verified:false};}
}
