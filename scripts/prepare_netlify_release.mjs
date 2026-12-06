import { readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Private build-only policy. This script is never copied into the browser bundle.
const PRIVATE_NAMES = /reallakshman19|reallaksh19|lakshman81-ai|nwv[-_]?7|\bnw7(?=[.:_-])/i;
const PRIVATE_FILES = new Set(['.nojekyll','vite.svg','newsdata/sections_cloudflare_manifest.json']);
const TEXT_FILE = /\.(?:js|mjs|cjs|css|html|json|svg|txt|xml|webmanifest|md)$/i;
const SOURCE_MAP = /(?:\/\/[#@]|\/\*[#@])\s*sourceMappingURL\s*=/;
const SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/
];

export async function prepareRelease(root) {
  if (!(await stat(path.join(root, 'index.html'))).isFile()) throw new Error('Production entry missing');
  let removed = 0;
  let checked = 0;
  const issues = [];
  async function visit(dir, prefix = '') {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const rel = prefix + e.name;
      const full = path.join(dir, e.name);
      if (e.isSymbolicLink()) { issues.push('Unexpected symbolic link: ' + rel); continue; }
      if (e.isDirectory()) {
        if (/^(?:\.git|\.github|src|scripts|docs|reports|audit|node_modules|cloudflare)$/i.test(e.name)) {
          issues.push('Unexpected private directory: ' + rel);
        } else await visit(full, rel + '/');
        continue;
      }
      if (PRIVATE_FILES.has(rel) || /\.md$/i.test(rel) || /\.map$/i.test(rel)) {
        await rm(full); removed++; continue;
      }
      if (/^\.|(?:^|\/)\.(?:env|git)|\.(?:pem|key|p12|pfx|bak|zip|log)$/i.test(rel) || PRIVATE_NAMES.test(rel)) {
        issues.push('Unexpected private asset path: ' + rel); continue;
      }
      if (!TEXT_FILE.test(rel)) continue;
      const text = await readFile(full, 'utf8'); checked++;
      if (PRIVATE_NAMES.test(text)) issues.push('Private identity in ' + rel);
      if (SOURCE_MAP.test(text)) issues.push('Source map reference in ' + rel);
      if (SECRET_PATTERNS.some(p => p.test(text))) issues.push('Credential pattern in ' + rel);
    }
  }
  await visit(root);
  if (issues.length) throw new Error('Public release exposure detected:\n' + issues.join('\n'));
  return { checked, removed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = await prepareRelease(path.resolve('dist'));
  console.log('Public release scan: ' + result.checked + ' text files checked, ' + result.removed + ' private/debug artifacts omitted.');
}
