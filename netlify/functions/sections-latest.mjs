// The browser never receives the private upstream URL, credentials or upstream errors.
import { configuredSourceRevisions, inspectPublicText } from '../../scripts/public_release_identity.mjs';

const MAX_BYTES = 10 * 1024 * 1024;
const reply = (status, code) => new Response(JSON.stringify({code}), {
  status, headers: {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
});
export async function serveSections(request, {endpoint, fetcher=fetch} = {}) {
  if (request.method !== 'GET') return reply(405,'method_not_allowed');
  let target;
  try {
    target = new URL(endpoint);
    if (target.protocol !== 'https:' || target.username || target.password || target.hash) throw new Error();
  } catch { return reply(503,'live_source_not_configured'); }
  try {
    const response = await fetcher(target, {
      redirect:'error', signal:AbortSignal.timeout(3500), headers:{Accept:'application/json'}
    });
    if (!response.ok || !response.body) return reply(502,'live_source_unavailable');
    const reader = response.body.getReader();
    let bytes = 0;
    const chunks = [];
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) { await reader.cancel(); return reply(502,'live_source_invalid'); }
      chunks.push(value);
    }
    const raw = new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
    const snapshot = JSON.parse(raw);
    const exposure = inspectPublicText(raw, { revisions: configuredSourceRevisions() });
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.sections || Object.values(exposure).some(Boolean))
      return reply(502,'live_source_invalid');
    return new Response(raw,{status:200,headers:{
      'Content-Type':'application/json; charset=utf-8',
      'Cache-Control':'public, max-age=30, s-maxage=30',
      'X-Content-Type-Options':'nosniff'
    }});
  } catch { return reply(502,'live_source_unavailable'); }
}
export default request => serveSections(request,{endpoint:process.env.SECTIONS_UPSTREAM_URL});
