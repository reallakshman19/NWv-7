/**
 * Market(Desktop) as one ZIP that starts without this repository: the program, its page already built, and nothing else.
 *   node scripts/pack_market_desktop.mjs needed          says whether the published download is out of date
 *   node scripts/pack_market_desktop.mjs <folder>        writes the ZIP and its label there. Needs market-b/dist, see market:b:build
 * Every file is searched for the names that may not become public, and nothing is written when one is found.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { DESKTOP_FILE, DESKTOP_LABEL, SITE_BRANCH, storeFile } from '../src/config/publicStore.js';
import { configuredSourceRevisions, inspectPublicText } from './public_release_identity.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FOLDER = 'Market-Desktop';
const STARTS = ['market-b/server/index.mjs', 'market-b/server/check.mjs', 'market-b/prepare.mjs'];
/** A change in one of these makes a new version. Changes elsewhere in the app don't, so nobody has to download it again for them. */
const SOURCES = ['market-b', 'run_market_b.bat', 'src/market-b', 'src/market-s', 'src/market', 'src/config/settings_market.js', 'src/config/publicStore.js', 'src/pages/MarketBPage.jsx', 'src/pages/MarketSPage.jsx', 'scripts/pack_market_desktop.mjs', 'package-lock.json'];
const posix = file => file.replaceAll('\\', '/');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function filesIn(root, name) {
  const full = path.join(root, name), info = fs.statSync(full, { throwIfNoEntry: false });
  if (!info) return [];
  if (info.isFile()) return [posix(name)];
  return fs.readdirSync(full).sort().flatMap(item => filesIn(root, name + '/' + item));
}
export function versionOf(root = ROOT) {
  const hash = crypto.createHash('sha256');
  for (const file of SOURCES.flatMap(name => filesIn(root, name))) {
    if (/^market-b\/(?:dist|test)\/|\.test\.jsx?$/.test(file)) continue;
    // Windows may check files out with other line ends.
    hash.update(file + '\n').update(fs.readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n'));
  }
  return hash.digest('hex').slice(0, 16);
}

/** Code that the program shares with the page loads React, so its small package comes along. Another library stops the packing. */
const LIBRARIES = new Set(['react']);
/** The program's own files: everything its starting points lead to. */
export function programFiles(root = ROOT, starts = STARTS) {
  const found = new Set(), libraries = new Set(), open = [...starts];
  while (open.length) {
    const file = open.pop();
    if (found.has(file)) continue;
    found.add(file);
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const names = [...text.matchAll(/(?:^|[\s;}])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]/g), ...text.matchAll(/(?:^|[\s;])import\s*['"]([^'"]+)['"]/g), ...text.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g), ...text.matchAll(/new Worker\(new URL\(\s*['"]([^'"]+)['"]/g)].map(match => match[1]);
    for (const name of names) {
      if (name.startsWith('node:')) continue;
      if (LIBRARIES.has(name)) { libraries.add(name); continue; }
      if (!name.startsWith('.')) throw new Error(`${file} needs "${name}", which the download would not have`);
      open.push(path.posix.join(path.posix.dirname(file), name));
    }
  }
  return [...[...found].sort(), ...[...libraries].flatMap(name => filesIn(root, 'node_modules/' + name)).filter(file => !/\.development\.js$|\.md$/.test(file) || /\/cjs\/react\.development\.js$/.test(file))];
}

/** The licences of the libraries that are built into the page. */
function licences(root) {
  const { dependencies = {}, devDependencies = {} } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')), parts = [];
  const used = new Set([...filesIn(root, 'src/market-b'), 'src/main.jsx', 'src/App.jsx'].filter(file => /(?<!\.test)\.jsx?$/.test(file) && fs.existsSync(path.join(root, file))).flatMap(file => [...fs.readFileSync(path.join(root, file), 'utf8').matchAll(/(?:from|import\()\s*['"]((?:@[\w.-]+\/)?[\w.-]+)[^'"]*['"]/g)].map(match => match[1])));
  for (const name of [...new Set([...Object.keys(dependencies), ...Object.keys(devDependencies).filter(item => used.has(item))])].sort()) {
    const folder = path.join(root, 'node_modules', name); if (!fs.existsSync(folder)) continue;
    const { version, license } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
    const texts = fs.readdirSync(folder).filter(file => /^(?:licen[cs]e|notice)(?:\.|$)/i.test(file)).map(file => fs.readFileSync(path.join(folder, file), 'utf8').trim());
    parts.push([`${name} ${version}, ${license ?? 'see its site'}`, ...texts].join('\n\n'));
  }
  return parts.join('\n\n' + '-'.repeat(70) + '\n\n') + '\n';
}

/** A plain ZIP, as Windows Explorer opens it. */
export function zip(files, at = new Date()) {
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1), date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  const parts = [], list = []; let offset = 0;
  for (const [name, bytes] of files) {
    const title = Buffer.from(name), packed = zlib.deflateRawSync(bytes, { level: 9 }), smaller = packed.length < bytes.length, body = smaller ? packed : bytes;
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0); about.writeUInt16LE(0x0800, 2); about.writeUInt16LE(smaller ? 8 : 0, 4); about.writeUInt16LE(time, 6); about.writeUInt16LE(date, 8);
    about.writeUInt32LE(zlib.crc32(bytes), 10); about.writeUInt32LE(body.length, 14); about.writeUInt32LE(bytes.length, 18); about.writeUInt16LE(title.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), about, title, body);
    const more = Buffer.alloc(14); more.writeUInt32LE(offset, 10);
    list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), about, more, title);
    offset += 4 + about.length + title.length + body.length;
  }
  const index = Buffer.concat(list), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(index.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}

export function pack({ root = ROOT, out, now = new Date(), revisions = configuredSourceRevisions() }) {
  if (!fs.existsSync(path.join(root, 'market-b/dist/index.html'))) throw new Error('Build the page first: npm run market:b:build');
  const id = versionOf(root), built = now.toISOString(), lines = text => Buffer.from(text.replace(/\r?\n/g, '\r\n'));
  const files = [
    ['START HERE.txt', lines(fs.readFileSync(path.join(root, 'market-b/start-here.txt'), 'utf8'))],
    ['run_market_b.bat', lines(fs.readFileSync(path.join(root, 'run_market_b.bat'), 'utf8'))],
    ['package.json', Buffer.from(JSON.stringify({ name: 'market-desktop', private: true, type: 'module' }, null, 2) + '\n')],
    ['market-b/packaged.json', Buffer.from(JSON.stringify({ id, built }) + '\n')],
    ['LICENCES.txt', lines(licences(root))],
    ...programFiles(root).map(file => [file, fs.readFileSync(path.join(root, file))]),
    ...filesIn(root, 'market-b/dist').filter(file => !/\.(?:md|map)$|\/(?:\.nojekyll|\.built-from|vite\.svg)$/i.test(file)).map(file => [file, fs.readFileSync(path.join(root, file))]),
  ];
  // The name of a file can give something away too, so it is not repeated here.
  const shown = files.filter(([name, bytes]) => { const inside = inspectPublicText(bytes.toString('utf8'), { revisions }), title = inspectPublicText(name, { revisions }); return inside.identity || inside.credential || inside.sourceRevision || title.identity || title.sourceRevision; });
  if (shown.length) throw new Error('A private name, key or revision is in: ' + shown.map(([name]) => (inspectPublicText(name, { revisions }).identity ? 'a file name' : name)).join(', '));
  const bytes = zip(files.map(([name, body]) => [FOLDER + '/' + name, body]), now), label = { id, built, file: DESKTOP_FILE, bytes: bytes.length, sha256: sha(bytes) };
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, DESKTOP_FILE), bytes);
  fs.writeFileSync(path.join(out, DESKTOP_LABEL), JSON.stringify(label) + '\n');
  return { ...label, files: files.length };
}

/** True when there is no published download, or one of another version. Without an answer the next run asks again. */
export async function isNeeded(id, fetcher = fetch) {
  const reply = await fetcher(storeFile(DESKTOP_LABEL, SITE_BRANCH), { signal: AbortSignal.timeout(15_000) });
  if (reply.status === 404) return true;
  if (!reply.ok) throw new Error('The published download answered ' + reply.status);
  return (await reply.json()).id !== id;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [wish] = process.argv.slice(2);
  if (wish === 'needed') {
    const needed = await isNeeded(versionOf()).catch(error => { console.error(`::notice::${error.message}. The download stays as it is.`); return false; });
    console.log('needed=' + needed);
  } else {
    if (!wish) throw new Error('Say where the ZIP goes');
    const { file, bytes, files, id } = pack({ out: path.resolve(wish) });
    console.log(`${file}: ${files} files, ${(bytes / 1048576).toFixed(1)} MB, version ${id}`);
  }
}
