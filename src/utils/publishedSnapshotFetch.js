export function isLocalAppPreview() {
  const location = globalThis.window?.location;
  if (!location) return false;
  try {
    const url = new URL(location.href || location.origin);
    return ['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

// Current publications can outlive the app build that bundled an older copy.
// Bound actual response bytes before JSON parsing, including chunked responses.
export async function readPublishedSnapshot(response, maxBytes = 2000000, {expectedSha256=null,onDigest=null}={}) {
  const parse=async (body,bytes)=>{
    if(expectedSha256||onDigest){
      if(!globalThis.crypto?.subtle){
        if(expectedSha256)throw Error('Publication digest verification unavailable');
      }else{
        bytes??=new TextEncoder().encode(body);
        const digest=[...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
        if(expectedSha256&&expectedSha256!==digest)throw Error('Publication content digest mismatch');
        onDigest?.(digest);
      }
    }
    return JSON.parse(body);
  };
  if (!response?.ok) throw Error(`Publication HTTP ${response?.status || 'unavailable'}`);
  if (Number(response.headers?.get?.('content-length')) > maxBytes) {
    await response.body?.cancel?.();
    throw Error('Publication exceeds size limit');
  }
  if (response.body?.getReader) {
    const reader = response.body.getReader(); const parts = []; let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > maxBytes) { await reader.cancel(); throw Error('Publication exceeds size limit'); }
        parts.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes=new Uint8Array(size);let offset=0;
    for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
    return parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes),bytes);
  }
  // Compatibility with browser response doubles and non-streaming runtimes.
  const body = typeof response.text === 'function' ? await response.text() : JSON.stringify(await response.json());
  if (new TextEncoder().encode(body).byteLength > maxBytes) throw Error('Publication exceeds size limit');
  return parse(body);
}
