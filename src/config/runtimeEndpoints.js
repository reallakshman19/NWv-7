// Netlify exposes a same-origin endpoint; other static hosts use bundled snapshots.
export const PRODUCTION_RUNTIME_ENDPOINTS = Object.freeze({
  sectionsAuthority: import.meta.env.VITE_STATIC_FRONTEND === 'true' ? 'cloudflare' : 'github',
  sectionsAuthorityUrl: import.meta.env.VITE_STATIC_FRONTEND === 'true' ? '/api/public/sections/latest' : '',
});
