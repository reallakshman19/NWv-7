/**
 * Before Market_B starts: the right Node, the libraries it needs, and a page built from the files as they are now.
 * The downloaded version, made by scripts/pack_market_desktop.mjs, has its page ready and needs only the right Node.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const at = (...parts) => path.join(ROOT, ...parts);
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Market(Desktop) needs Node 22.13 or newer. This PC has ${process.versions.node}. Get the LTS version from https://nodejs.org`);
  process.exit(1);
}
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };
/** A short name for the state of some files and folders. It changes when any of them does. */
export function stateOf(root, names) {
  const hash = crypto.createHash('sha256');
  const add = file => {
    const info = fs.statSync(file, { throwIfNoEntry: false });
    if (info?.isDirectory()) for (const name of fs.readdirSync(file).sort()) add(path.join(file, name));
    else if (info) hash.update(path.relative(root, file).replaceAll('\\', '/') + '\n').update(fs.readFileSync(file));
  };
  for (const name of names) add(path.join(root, name));
  return hash.digest('hex').slice(0, 32);
}
function run(command, what) {
  console.log(what);
  const { status } = spawnSync(command, { cwd: ROOT, stdio: 'inherit', shell: true });
  if (status !== 0) { console.error('That did not work. The lines above say why.'); process.exit(1); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && !fs.existsSync(at('market-b', 'packaged.json'))) {
  const libraries = stateOf(ROOT, ['package-lock.json']), librariesFile = at('node_modules', '.market-b-libraries');
  if (read(librariesFile) !== libraries) {
    run('npm ci --include=dev --no-audit --no-fund', 'Getting the libraries. This takes a few minutes the first time.');
    fs.writeFileSync(librariesFile, libraries);
  }
  const page = stateOf(ROOT, ['src', 'market-b/server/calc', 'index.html', 'vite.config.js', 'package-lock.json']), pageFile = at('market-b', 'dist', '.built-from');
  if (read(pageFile) !== page) {
    run('npm run market:b:build', 'Building the page. This takes about a minute.');
    fs.writeFileSync(pageFile, page);
  }
}
