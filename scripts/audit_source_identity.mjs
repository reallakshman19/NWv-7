// Advisory tracked-source inventory; never a publication or application gate.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { inspectPublicText } from './public_release_identity.mjs';

const paths = execFileSync('git', ['ls-files', '-z'], {maxBuffer: 32 * 1024 * 1024})
  .toString('utf8').split('\0').filter(Boolean);
const totals = {tracked: paths.length, text: 0, binary: 0, skipped: 0, pathMatches: 0, contentMatches: 0};
const matches = [];
function safePath(path) {
  return path.split('/').map(part => inspectPublicText(part).identity ? '[identity]' : part).join('/');
}
for (const path of paths) {
  try {
    const pathMatch = inspectPublicText(path).identity;
    if (pathMatch) totals.pathMatches++;
    if (!lstatSync(path).isFile()) {
      totals.skipped++;
      if (pathMatch) matches.push({path: safePath(path), pathMatch, content: 'not scanned'});
      continue;
    }
    const bytes = readFileSync(path);
    const binary = bytes.subarray(0, 8192).includes(0);
    if (binary) totals.binary++; else totals.text++;
    // Inspect literal and encoded text, plus visible embedded binary metadata.
    // Compressed payloads and image pixels are outside this text-only inventory.
    const contentMatch = inspectPublicText(bytes.toString('utf8')).identity;
    if (contentMatch) totals.contentMatches++;
    if (pathMatch || contentMatch) matches.push({path: safePath(path), pathMatch, contentMatch, binary});
  } catch {
    totals.skipped++;
  }
}
console.log(JSON.stringify({scope: 'Tracked source identity inventory (advisory)', totals, matches}, null, 2));
