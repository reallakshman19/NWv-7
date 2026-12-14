import {validatePublicationEdition} from '../../../src/utils/publicationEdition.js';
import {allowedPublication} from './publicationPaths.mjs';
export function editionFromPublicTree(revision,committedAt,tree){
  if(!/^[a-f0-9]{40}$/.test(revision)||!Number.isFinite(committedAt)||committedAt<=0||tree?.truncated||!Array.isArray(tree?.tree))throw Error('invalid_public_tree');
  const files={};
  for(const row of tree.tree){
    if(row.type==='blob'&&allowedPublication(row.path)&&/^[a-f0-9]{40}$/.test(row.sha)&&Number.isSafeInteger(row.size)&&row.size>=0)files[row.path]={blob:row.sha,size:row.size};
  }
  const edition={version:1,revision,committedAt,files};
  if(!validatePublicationEdition(edition))throw Error('incomplete_publication_edition');
  return edition;
}
const cache=new Map();
export async function loadEdition(env){
  const key=env.GITHUB_REPOSITORY+'@'+env.GITHUB_REF;
  const seconds=Number(env.MANIFEST_CACHE_SECONDS);
  if(!Number.isInteger(seconds)||seconds<1||seconds>3600)throw Error('manifest_cache_interval_required');
  if(cache.get(key)?.until>Date.now())return cache.get(key).value;
  // Workers cannot safely share outstanding fetch I/O across request contexts.
  // Reuse only completed immutable metadata in this isolate.
  {
    const token=env.GITHUB_MANIFEST_TOKEN||env.GITHUB_RECOVERY_TOKEN;
    const api=async(path)=>{
      const response=await fetch('https://api.github.com/repos/'+env.GITHUB_REPOSITORY+path,{redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'application/vnd.github+json','User-Agent':'freshness-publication',...(token?{Authorization:'Bearer '+token}:{})}});
      if(!response.ok)throw Error('manifest_github_'+response.status);
      return response.json();
    };
    const commit=await api('/commits/'+encodeURIComponent(env.GITHUB_REF));
    const root=await api('/git/trees/'+commit.commit.tree.sha);
    const publicTree=root.tree.find(x=>x.path==='public'&&x.type==='tree');
    if(!publicTree)throw Error('public_tree_missing');
    const tree=await api('/git/trees/'+publicTree.sha+'?recursive=1');
    const value=editionFromPublicTree(commit.sha,Date.parse(commit.commit.committer.date),tree);
    cache.set(key,{value,until:Date.now()+seconds*1000});return value;
  }
}
