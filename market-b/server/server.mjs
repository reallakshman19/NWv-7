/** The web server: the page, the API and the live stream, on this PC only. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { API, HOST } from './config.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const SAFE = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin' };
/** A full backup of the old page can hold years of prices. Nothing else needs to be this large. */
const MAX_BODY = 32 * 1024 * 1024, MAX_FILE = 300 * 1024 * 1024;

async function readBody(request, most) {
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > most) throw Object.assign(new Error('That is too large'), { status: 413 });
    chunks.push(chunk);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('That could not be read'), { status: 400 }); }
}

export function createServer({ app, api, auth, site, log = () => {} }) {
  const root = path.resolve(site);
  const sendJson = (response, status, value) => {
    const text = JSON.stringify(value ?? null);
    response.writeHead(status, { ...SAFE, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(text) });
    response.end(text);
  };
  const plain = (response, status, text) => { response.writeHead(status, { ...SAFE, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); response.end(text); };

  function stream(request, response, id) {
    response.writeHead(200, { ...SAFE, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    response.write('retry: 2000\n\n');
    let open = true;
    const end = () => { if (!open) return; open = false; clearInterval(beat); app.live.dropScreen(id, send); };
    const send = (type, body) => {
      if (!open) return;
      // A page that stopped reading must not fill this program's memory. It reconnects by itself.
      if (response.writableLength > 8 * 1024 * 1024) { end(); response.destroy(); return; }
      response.write(`event: ${type}\ndata: ${JSON.stringify(body)}\n\n`);
    };
    const beat = setInterval(() => { if (open) response.write(': still here\n\n'); }, 15_000);
    request.on('close', end); response.on('error', end);
    app.live.addScreen(id, send);
  }

  function file(request, response, pathname) {
    let name;
    try { name = decodeURIComponent(pathname); } catch { return plain(response, 400, 'Bad address'); }
    const target = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (target !== root && !target.startsWith(root + path.sep)) return plain(response, 404, 'Not found');
    fs.stat(target, (error, info) => {
      if (error || !info.isFile()) return plain(response, 404, fs.existsSync(path.join(root, 'index.html')) ? 'Not found' : 'The page has not been built yet. Close this window and start run_market_b.bat again.');
      const kind = path.extname(target).toLowerCase(), hashed = target.startsWith(path.join(root, 'assets') + path.sep);
      response.writeHead(200, {
        ...SAFE, 'Content-Type': TYPES[kind] ?? 'application/octet-stream', 'Content-Length': info.size, 'Cache-Control': hashed ? 'private, max-age=31536000, immutable' : 'no-cache',
        ...(kind === '.html' ? { 'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; form-action 'self'", 'X-Frame-Options': 'DENY' } : {}),
      });
      if (request.method === 'HEAD') return response.end();
      return fs.createReadStream(target).on('error', () => response.destroy()).pipe(response);
    });
    return undefined;
  }

  return http.createServer(async (request, response) => {
    try {
      if (!auth.hostOk(request)) return plain(response, 403, 'Refused');
      const url = new URL(request.url, `http://${request.headers.host}`);
      if (url.pathname === '/open') {
        if (!auth.takeLaunchKey(url.searchParams.get('key'))) return plain(response, 403, 'This link was already used. Start Market(Desktop) again with run_market_b.bat.');
        response.writeHead(303, { ...SAFE, 'Set-Cookie': auth.cookie(), Location: '/#/market-b', 'Cache-Control': 'no-store' });
        return response.end();
      }
      if (url.pathname.startsWith('/api/')) {
        if (!auth.fromHere(request)) return sendJson(response, 403, { error: 'Refused' });
        if (!auth.signedIn(request)) return sendJson(response, 401, { error: 'Open Market(Desktop) with run_market_b.bat' });
        if (!url.pathname.startsWith(API + '/')) return sendJson(response, 404, { error: 'There is no such address' });
        const route = url.pathname.slice(API.length);
        if (route === '/stream' && request.method === 'GET') {
          const id = url.searchParams.get('client') ?? '';
          return /^[\w-]{8,60}$/.test(id) ? stream(request, response, id) : sendJson(response, 400, { error: 'This page has no name' });
        }
        const body = request.method === 'GET' ? null : await readBody(request, route === '/portfolio/open' ? MAX_FILE : MAX_BODY);
        return sendJson(response, 200, await api.answer(request.method, route, url.searchParams, body));
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') return plain(response, 405, 'Not allowed');
      return file(request, response, url.pathname);
    } catch (error) {
      if (response.headersSent) return response.destroy();
      // Only errors meant for the reader carry a status. Anything else goes to the log.
      const status = error.status >= 400 && error.status < 600 ? error.status : ['SourceError', 'FormulaError'].includes(error.name) ? 502 : 500;
      if (status === 500) log(`${request.method} ${request.url.split('?')[0]} failed: ${error.stack ?? error.message}`);
      return sendJson(response, error.name === 'SourceError' ? 502 : status, { error: status === 500 ? 'Something went wrong. Details are in the log file' : app.tokens.hide(error.message), code: error.code || undefined, at: error.at });
    }
  });
}
export const listen = (server, port) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, HOST, () => { server.off('error', reject); resolve(server.address().port); }); });
