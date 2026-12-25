// Runs after the build. Tells Netlify where the fresh news is, so that neither this code nor the browser knows the address.
// NEWS_SOURCE is "owner/name" of the public GitHub repository with the news. Netlify keeps it as an environment variable.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const source = String(process.env.NEWS_SOURCE || '').trim();
const [owner, name] = source.split('/');
if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(source)) {
  console.error('\nThe environment variable NEWS_SOURCE is missing or wrong. In Netlify, add it under Project configuration > Environment variables as owner/name, then build again.\n');
  process.exit(1);
}
for (const file of await readdir('dist', { recursive: true, withFileTypes: true })) {
  if (file.isFile() && (await readFile(`${file.parentPath}/${file.name}`, 'latin1')).toLowerCase().includes(owner.toLowerCase())) {
    console.error(`\nStopped: ${file.name} names the news source.\n`);
    process.exit(1);
  }
}
const site = `https://${owner}.github.io/${name}`;
await writeFile('dist/_redirects', `${[
  '/_redirects /index.html 404!',
  '/api/public/topic-search /.netlify/functions/topic-search 200!',
  `/newsdata/* ${site}/newsdata/:splat 200!`,
  `/data/* ${site}/data/:splat 200!`,
  `/market-desktop.zip ${site}/market-desktop.zip 200!`,
  `/market-desktop.json ${site}/market-desktop.json 200!`,
  `/store/* https://raw.githubusercontent.com/${source}/main/:splat 200!`,
  `/store-edit/* https://github.com/${source}/edit/main/:splat 302!`,
].join('\n')}\n`);
console.log('The news source is connected.');
