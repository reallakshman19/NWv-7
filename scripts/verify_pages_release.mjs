import { createHash } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ENTRY = /^assets\/index-[A-Za-z0-9_-]+\.js$/;
const HASH = /^[0-9a-f]{64}$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const attribute = (tag, name) => new RegExp('(?:^|\\s)' + name + '=["\\\']([^"\\\']+)["\\\']', 'i').exec(tag)?.[1];

export function readEntryPath(html) {
  const meta = [...html.matchAll(/<meta\b[^>]*>/gi)]
    .map(match => match[0]).find(tag => attribute(tag, 'name') === 'nw-app-build');
  const script = [...html.matchAll(/<script\b[^>]*>/gi)]
    .map(match => match[0]).find(tag => attribute(tag, 'type') === 'module' && attribute(tag, 'src'));
  const entry = attribute(meta || '', 'content');
  if (!ENTRY.test(entry || '') || attribute(script || '', 'src') !== './' + entry) {
    throw new Error('Application entry is missing, stale, or not relative to its Pages project');
  }
  return entry;
}

export async function inspectArtifact(root) {
  const html = await readFile(path.join(root, 'index.html'), 'utf8');
  const entry = readEntryPath(html);
  const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  if (manifest.start_url !== './' || manifest.scope !== './') throw new Error('Pages manifest leaves project scope');
  await Promise.all(['sw.js','app-icon.svg','newsdata/sections_latest.json']
    .map(file => access(path.join(root, file))));
  return { entry, sha256: digest(await readFile(path.join(root, entry))) };
}

export async function verifyServedOnce(value, entry, sha256, fetcher = fetch) {
  if (!ENTRY.test(entry) || !HASH.test(sha256)) throw new Error('Invalid expected release artifact');
  const root = new URL(value);
  if (root.protocol !== 'https:' || root.username || root.password || root.search || root.hash) throw new Error('Invalid Pages deployment URL');
  root.pathname = root.pathname.replace(/\/?$/, '/');
  const index = new URL(root);
  index.searchParams.set('release_check', path.basename(entry));
  const options = { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) };
  const res = await fetcher(index, options);
  if (!res.ok || readEntryPath(await res.text()) !== entry) throw new Error('Published index has not served the expected release');
  const asset = await fetcher(new URL(entry, root), { ...options, signal: AbortSignal.timeout(10000) });
  if (!asset.ok || digest(Buffer.from(await asset.arrayBuffer())) !== sha256) throw new Error('Published JavaScript bytes do not match the build');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [, , mode, ...args] = process.argv;
  if (mode === 'artifact') {
    const {entry, sha256} = await inspectArtifact(args[0]);
    console.log('entry=' + entry + '\nsha256=' + sha256);
  } else if (mode === 'served') {
    let failure;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try { await verifyServedOnce(...args); failure = null; break; }
      catch (error) { failure = error; if (attempt < 5) await new Promise(resolve => setTimeout(resolve, 5000)); }
    }
    if (failure) throw new Error('Pages deployment returned, but the served release could not be verified', { cause: failure });
    console.log('Published index and JavaScript match the inspected Pages build.');
  } else throw new Error('Expected artifact or served');
}
