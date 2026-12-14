import {SHARED_PUBLICATION_PATHS,isRegisteredPublicationPath} from './publicationPathRegistry.js';
// Immutable Git tree identities; never compare hashes as chronological clocks.
export const PUBLICATION_CHANGE_EVENT='nw:publication-edition';
const SHA=/^[a-f0-9]{40}$/;
export function validatePublicationEdition(value){
  if(value?.version!==1||!SHA.test(value.revision||'')||!Number.isFinite(value.committedAt)||value.committedAt<=0||!value.files||Array.isArray(value.files)||typeof value.files!=='object')return false;
  return SHARED_PUBLICATION_PATHS.every(path=>Object.hasOwn(value.files,path))&&Object.entries(value.files).every(([path,x])=>isRegisteredPublicationPath(path)&&SHA.test(x?.blob||'')&&Number.isSafeInteger(x.size)&&x.size>0);
}
export function publicationChanges(previous,next){
  if(!validatePublicationEdition(next))return [];
  return [...new Set([...Object.keys(previous?.files||{}),...Object.keys(next.files)])].filter(path=>previous?.files?.[path]?.blob!==next.files[path]?.blob);
}
let accepted=null,rootVersion=0,serial=0;
const pathVersions=new Map();
export function clearPublicationEdition(){accepted=null;rootVersion++;pathVersions.clear();}
// Cache keys follow actual blob changes, not unrelated commits or TTL expiry.
export function publicationFingerprint(paths=[]){return paths.length?JSON.stringify([rootVersion,...paths.map(path=>pathVersions.get(path)||0)]):'';}
export function currentPublicationEdition(base,now=Date.now()){
  return accepted?.base===base&&accepted.expiresAt>now?accepted.edition:null;
}
export function acceptPublicationEdition(base,edition,expiresAt){
  if(!validatePublicationEdition(edition)||edition.committedAt>Date.now()+300000)return null;
  const prior=accepted?.base===base?accepted.edition:null;
  // Equal-clock conflicting revisions cannot be ordered by their SHA. Retain the accepted edition.
  if(prior&&(edition.committedAt<prior.committedAt||(edition.committedAt===prior.committedAt&&edition.revision!==prior.revision)))return null;
  if(accepted&&accepted.base!==base){rootVersion++;pathVersions.clear();}
  const changed=publicationChanges(prior,edition);
  for(const path of changed)pathVersions.set(path,++serial);
  accepted={base,edition,expiresAt};
  return changed;
}
export function pinnedPublicationUrl(path,base,now=Date.now()){
  const edition=currentPublicationEdition(base,now);
  return edition?.files[path]?new URL('edition/'+edition.revision+'/'+path,base).href:null;
}
export function subscribePublicationPaths(paths,listener){
  if(typeof window==='undefined')return ()=>{};
  const wanted=new Set(paths);
  const receive=event=>{
    if(event.detail?.paths?.some(path=>wanted.has(path)))listener(event.detail);
  };
  window.addEventListener(PUBLICATION_CHANGE_EVENT,receive);
  return ()=>window.removeEventListener(PUBLICATION_CHANGE_EVENT,receive);
}
