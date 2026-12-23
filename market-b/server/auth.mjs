/**
 * Who may talk to this program: a browser on this PC that was opened by run_market_b.bat.
 * Other addresses, other sites and other programs without the cookie are refused.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const COOKIE = 'market_b';
const same = (a, b) => {
  const [x, y] = [a, b].map(value => crypto.createHash('sha256').update(String(value)).digest());
  return crypto.timingSafeEqual(x, y);
};

/** Readable only by this Windows or Unix user. */
export function writePrivate(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const draft = file + '.part';
  try { fs.writeFileSync(draft, text, { mode: 0o600 }); fs.renameSync(draft, file); } catch (error) { fs.rmSync(draft, { force: true }); throw error; }
}
export const readPrivate = file => { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; } };

export function createAuth({ folder, port }) {
  const file = path.join(folder, 'session');
  let secret = readPrivate(file);
  if (!/^[\w-]{43}$/.test(secret)) { secret = crypto.randomBytes(32).toString('base64url'); try { writePrivate(file, secret); } catch { /* no room: this start still works, the next one signs the page in again */ } }
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  let launch = crypto.randomBytes(24).toString('base64url');
  let newKey = () => {};

  const cookieOf = request => (request.headers.cookie ?? '').split(/;\s*/).find(item => item.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) ?? '';
  return {
    launchPath: () => '/open?key=' + launch,
    /** The address bar must show this program. That also stops another site's name from pointing here. */
    hostOk: request => hosts.has(String(request.headers.host ?? '').toLowerCase()),
    fromHere(request) {
      const origin = request.headers.origin;
      const site = request.headers['sec-fetch-site'];
      if (origin && ![...hosts].some(host => origin === 'http://' + host)) return false;
      if (site && site !== 'same-origin' && site !== 'none') return false;
      return request.method === 'GET' || request.headers['x-market-b'] === '1';
    },
    signedIn: request => same(cookieOf(request), secret),
    /** The launch key works once. A new one is made straight away. */
    takeLaunchKey(key) {
      if (!same(key ?? '', launch)) return false;
      launch = crypto.randomBytes(24).toString('base64url');
      newKey();
      return true;
    },
    onNewKey(listener) { newKey = listener; },
    cookie: () => `${COOKIE}=${secret}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`,
  };
}

/** The Upstox token. It goes to Upstox and nowhere else: not to the page, the log, the database or a backup. */
export function createTokenBox({ folder, now = Date.now }) {
  const file = path.join(folder, 'upstox-token');
  let token = readPrivate(file);
  let refused = null;
  const expiry = () => {
    try { const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')); return Number.isFinite(exp) ? exp * 1000 : null; }
    catch { return null; }
  };
  return {
    read: () => (token && !refused && !(expiry() && expiry() <= now()) ? token : ''),
    save(value) {
      const clean = String(value ?? '').trim();
      if (!/^[\w.~+/=-]{20,4096}$/.test(clean)) throw Object.assign(new Error('That does not look like an Upstox token'), { status: 400 });
      token = clean; refused = null; writePrivate(file, clean);
    },
    remove() { token = ''; refused = null; fs.rmSync(file, { force: true }); },
    markRefused() { if (token) refused = now(); },
    status() {
      const expires = expiry();
      const state = !token ? 'missing' : expires && expires <= now() ? 'expired' : refused ? 'refused' : 'ready';
      return { state, expires, renewSoon: state === 'ready' && expires !== null && expires - now() < 30 * 86_400_000 };
    },
    hide: text => (token ? String(text).replaceAll(token, '[token]') : String(text)),
  };
}
