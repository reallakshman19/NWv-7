import {sharedPublicationUrl} from './sharedPublication.js';
// A separately published snapshot endpoint is optional; the default is the
// current deployment. Never infer a repository or owner from the hostname.
export function configuredSnapshotUrl(path) {
  const shared=sharedPublicationUrl(path);
  if(shared)return shared;
  // The public Netlify release uses only its own published snapshots.
  if (import.meta.env.VITE_STATIC_FRONTEND === 'true') return null;
  const base = String(import.meta.env.VITE_PUBLISHED_SNAPSHOT_BASE_URL || '').trim();
  if (!base) return null;
  try {
    const url = new URL(base);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    return new URL(path.replace(/^\/+/, ''), url.href.replace(/\/?$/, '/')).href;
  } catch { return null; }
}

// Explicit public GitHub data origin for Insight only. The shared relay
// remains available, while raw immutable details and mutable pointers can
// advance without a new application build.
export function insightDatasetUrl(path,base=import.meta.env.VITE_INSIGHT_PUBLICATION_BASE_URL){
 const clean=path.replace(/^\/+/, '');
 if(!/^newsdata\/insight_story_first\/(?:status|manifest(?:\.previous)?|(?:detail|candidates)-[a-f0-9]{64})\.json$/.test(clean)||!base)return null;
 try{
  const url=new URL(base);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return null;
  url.pathname=url.pathname.replace(/\/?$/,'/');
  return new URL(clean,url.href).href;
 }catch{return null;}
}
export function publicationUrls(path, { base = import.meta.env.BASE_URL || '/', localFirst = false } = {}) {
  const deployed = base.replace(/\/$/, '') + '/' + path.replace(/^\/+/, '');
  const configured = configuredSnapshotUrl(path);
  const independent=insightDatasetUrl(path);
  return [...new Set((localFirst ? [deployed, independent, configured] : [independent, configured, deployed]).filter(Boolean))];
}
