// Makes a clean copy of the app for a repository of its own: only files the build uses, no tests, notes, plans,
// workflows, news files or history, and no name of this project or its owner.
// Usage: node scripts/clean-copy/make.mjs <folder>     The folder may be a clone: its .git stays, everything else is replaced.
import { existsSync, realpathSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { build } from 'vite';
import { inspectPublicText } from '../public_release_identity.mjs';
import { PUBLIC_STORE } from '../../src/config/publicStore.js';

const ROOT = realpathSync(process.cwd());
const TEMPLATE = path.join(ROOT, 'scripts/clean-copy/template');
const out = process.argv[2] && path.resolve(process.argv[2]);
if (!out || out === ROOT || ROOT.startsWith(out + path.sep) || out.startsWith(ROOT + path.sep)) throw new Error('Name a folder outside this project');
const present = existsSync(out) ? await readdir(out) : [];
if (present.length && !present.includes('.git')) throw new Error('The folder is not empty and is not a git clone');

// 1. The files the build really reads, web workers and imported styles included.
const used = new Set();
const note = id => {
  const file = id.replace(/^\0+/, '').split('?')[0];
  if (path.isAbsolute(file) && file.startsWith(ROOT + path.sep) && !file.includes('node_modules') && existsSync(file)) used.add(path.relative(ROOT, file));
};
const listen = () => ({ name: 'used-files', load(id) { note(id); return null; }, buildEnd() { this.getWatchFiles().forEach(note); }, generateBundle() { this.getWatchFiles().forEach(note); } });
process.env.VITE_STATIC_FRONTEND = 'true';
process.env.VITE_SECTIONS_AUTHORITY = 'github';
await build({ logLevel: 'error', build: { write: false }, plugins: [listen()], worker: { format: 'es', plugins: () => [listen()] } });

const files = new Set([...used].map(file => file.split(path.sep).join('/')).filter(file => /^(?:src|config|scripts)\//.test(file)));
for (const file of ['index.html', 'netlify/functions/topic-search.mjs']) files.add(file);
for (const file of execFileSync('git', ['ls-files', 'public'], { encoding: 'utf8' }).split('\n')) {
  if (file && !/^public\/(?:newsdata|data)\/|vite\.svg$|\.nojekyll$/.test(file)) files.add(file);
}
// The function reads files of the app too.
for (const start of ['netlify/functions/topic-search.mjs']) {
  const queue = [start];
  while (queue.length) {
    const file = queue.pop();
    for (const [, target] of (await readFile(file, 'utf8')).matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const next = path.join(path.dirname(file), target);
      if (!files.has(next)) files.add(next);
      if (!queue.includes(next) && next !== file) queue.push(next);
    }
  }
}

// 2. Copy, then lay the template over it.
for (const entry of present) if (entry !== '.git') await rm(path.join(out, entry), { recursive: true, force: true });
for (const file of files) { await mkdir(path.dirname(path.join(out, file)), { recursive: true }); await cp(file, path.join(out, file)); }
await cp(TEMPLATE, out, { recursive: true });

const change = async (file, from, to) => {
  const text = await readFile(path.join(out, file), 'utf8');
  if (text.split(from).length !== 2) throw new Error(`${file} changed; look at this step of make.mjs again`);
  await writeFile(path.join(out, file), text.replace(from, () => to));
};
const registry = 'src/market/registry/sourceRegistry.js';
await change(registry, "import { PUBLIC_STORE } from", 'import { storeFile } from');
await change(registry, "'https://github.com/' + PUBLIC_STORE", "storeFile('market/shared.txt')");
await change(registry, "['raw.githubusercontent.com','github.com']", '[new URL(storeFile(\'\')).hostname]');
const nse = 'src/market/services/nseDashboardClient.js';
if (files.has(nse)) await change(nse, /^export const NSE_PAGES_ORIGIN = .*\n/m.exec(await readFile(nse, 'utf8'))[0], '');

// 3. Only the packages the app needs.
const pack = JSON.parse(await readFile('package.json', 'utf8'));
await writeFile(path.join(out, 'package.json'), `${JSON.stringify({
  name: 'app', private: true, version: '1.0.0', type: 'module',
  scripts: { dev: 'vite', build: 'vite build && node scripts/links.mjs' },
  dependencies: pack.dependencies,
  devDependencies: Object.fromEntries(['@vitejs/plugin-react', 'vite'].map(key => [key, pack.devDependencies[key]])),
}, null, 2)}\n`);
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
await writeFile(path.join(out, 'package-lock.json'), JSON.stringify({ ...lock, name: 'app' }));
execFileSync('npm', ['install', '--package-lock-only', '--no-audit', '--no-fund'], { cwd: out, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });

// 4. Search every file and file name. One find stops the copy.
const owner = PUBLIC_STORE.split('/')[0];
const extra = new RegExp([owner, owner.replace(/-.*$/, ''), PUBLIC_STORE.replace('/', '.')].join('|'), 'i');
const found = [];
let count = 0;
for (const entry of await readdir(out, { recursive: true, withFileTypes: true })) {
  const file = path.relative(out, path.join(entry.parentPath, entry.name));
  if (!entry.isFile() || file.split(path.sep)[0] === '.git') continue;
  count += 1;
  const text = `${file}\n${await readFile(path.join(out, file), 'utf8')}`;
  const seen = inspectPublicText(text);
  if (seen.identity || seen.credential || extra.test(text)) found.push(file);
  if (/\.(?:md|test\.\w+|bak|txt)$/i.test(file)) found.push(`${file} (not code)`);
}
if (found.length) { console.error(`Stopped, look at:\n${found.join('\n')}`); process.exit(1); }
console.log(`Clean copy ready: ${count} files in ${out}. No private name found.`);
process.exit(0);
