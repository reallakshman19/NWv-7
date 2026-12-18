import {sharedPublicationUrl,normalizeSharedPublicationBase} from './sharedPublication.js';
import {isInsightPublicationPath} from './publicationPathRegistry.js';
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

// Insight is operator-configured, never a per-reader arbitrary URL. The
// shared publication relay is the normal fallback; bundled data remains usable.
export function insightDatasetBase(insight=import.meta.env?.VITE_INSIGHT_PUBLICATION_BASE_URL,shared=import.meta.env?.VITE_SHARED_PUBLICATION_BASE_URL){
 return normalizeSharedPublicationBase(insight)||normalizeSharedPublicationBase(shared);
}
export function insightDatasetUrl(path,base=insightDatasetBase()){
 const clean=String(path).replace(/^\/+/, '');
 if(!isInsightPublicationPath(clean))return null;
 const root=normalizeSharedPublicationBase(base);
 return root?new URL(clean,root).href:null;
}
export function publicationUrls(path, { base = import.meta.env.BASE_URL || '/', localFirst = false } = {}) {
  const deployed = base.replace(/\/$/, '') + '/' + path.replace(/^\/+/, '');
  const clean=String(path).replace(/^\/+/, '');
  if(isInsightPublicationPath(clean)){
    const shared=normalizeSharedPublicationBase(import.meta.env?.VITE_SHARED_PUBLICATION_BASE_URL);
    const independent=insightDatasetUrl(clean),fallback=insightDatasetUrl(clean,shared);
    return [...new Set((localFirst?[deployed,independent,fallback]:[independent,fallback,deployed]).filter(Boolean))];
  }
  const configured = configuredSnapshotUrl(path);
  return [...new Set((localFirst ? [deployed, configured] : [configured, deployed]).filter(Boolean))];
}
