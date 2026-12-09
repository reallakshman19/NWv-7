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

export function publicationUrls(path, { base = import.meta.env.BASE_URL || '/', localFirst = false } = {}) {
  const deployed = base.replace(/\/$/, '') + '/' + path.replace(/^\/+/, '');
  const configured = configuredSnapshotUrl(path);
  return [...new Set((localFirst ? [deployed, configured] : [configured, deployed]).filter(Boolean))];
}
