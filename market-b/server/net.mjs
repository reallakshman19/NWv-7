/** Every request this program makes to the outside goes through here. */
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const gunzip = promisify(zlib.gunzip);
export const HOSTS = new Set(['api.upstox.com', 'assets.upstox.com', 'mcp.nseindia.in', 'api.mfapi.in', 'portal.amfiindia.com', 'ntfy.sh', 'raw.githubusercontent.com']);

export class SourceError extends Error {
  constructor(message, { status = 0, code = '' } = {}) { super(message); this.name = 'SourceError'; this.status = status; this.code = code; }
}

export async function request(url, { method = 'GET', headers = {}, body, timeoutMs = 20_000, maxBytes = 24 * 1024 * 1024, fetchImpl = fetch } = {}) {
  const { hostname, protocol } = new URL(url);
  if (protocol !== 'https:' || !HOSTS.has(hostname)) throw new SourceError(hostname + ' is not on the list of allowed sources');
  let response;
  try {
    response = await fetchImpl(url, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    const declared = Number(response.headers.get('content-length'));
    if (declared > maxBytes) { await response.body?.cancel(); throw new SourceError('The reply is too large'); }
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw new SourceError('The reply is too large');
    return { status: response.status, headers: response.headers, bytes };
  } catch (error) {
    if (error instanceof SourceError) throw error;
    if (error.name === 'TimeoutError') throw new SourceError('No answer in time', { code: 'timeout' });
    throw new SourceError('Could not connect', { code: 'network' });
  }
}

export const toJson = bytes => { try { return JSON.parse(bytes.toString('utf8')); } catch { throw new SourceError('The reply could not be read'); } };
export const unzipJson = async bytes => { try { return JSON.parse((await gunzip(bytes, { maxOutputLength: 400 * 1024 * 1024 })).toString('utf8')); } catch { throw new SourceError('The file could not be read'); } };
