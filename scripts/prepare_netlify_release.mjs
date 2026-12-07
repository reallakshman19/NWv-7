import { readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { configuredSourceRevisions, inspectPublicText } from './public_release_identity.mjs';

const PRIVATE_FILES = new Set(['.nojekyll','vite.svg','newsdata/sections_cloudflare_manifest.json']);

export async function prepareRelease(root, { revisions = configuredSourceRevisions() } = {}) {
  if (!(await stat(path.join(root, 'index.html'))).isFile()) throw new Error('Production entry missing');
  let removed = 0;
  let checked = 0;
  const issues = [];
  async function visit(dir, prefix = '') {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const rel = prefix + e.name;
      const full = path.join(dir, e.name);
      // Do not repeat a forbidden value in build output, including filenames.
      const pathExposure = inspectPublicText(rel, { revisions });
      if (pathExposure.identity || pathExposure.sourceRevision) {
        issues.push('Private identifier in an asset path'); continue;
      }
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
      if (/^\.|(?:^|\/)\.(?:env|git)|\.(?:pem|key|p12|pfx|bak|zip|log)$/i.test(rel)) {
        issues.push('Unexpected private asset path: ' + rel); continue;
      }
      // Check all regular files: extensionless deployment metadata, copied
      // snapshots and embedded ASCII in non-text assets can be public too.
      if (!e.isFile()) { issues.push('Unexpected non-regular asset: ' + rel); continue; }
      const result = inspectPublicText(await readFile(full, 'utf8'), { revisions }); checked++;
      if (result.identity) issues.push('Private identity in ' + rel);
      if (result.mapReference) issues.push('Source map reference in ' + rel);
      if (result.credential) issues.push('Credential pattern in ' + rel);
      if (result.sourceRevision) issues.push('Source revision in ' + rel);
    }
  }
  await visit(root);
  if (issues.length) throw new Error('Public release exposure detected:\n' + issues.join('\n'));
  return { checked, removed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = await prepareRelease(path.resolve('dist'));
  console.log('Public release scan: ' + result.checked + ' files checked, ' + result.removed + ' private/debug artifacts omitted.');
}
