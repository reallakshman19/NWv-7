import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { gzipSync } from 'node:zlib';
import { coversIn } from './retail-offers/collectStoreOffers.mjs';
const list = JSON.parse(fs.readFileSync('src/config/retailOfferSources.json', 'utf8')).storeLists[0];
const html = execFileSync('python', ['scripts/retail-offers/read_public_page.py', list.url], { encoding: 'utf8', maxBuffer: 5e6 });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c-'));
for (const { url, image } of coversIn(html, list)) {
  const big = image.replace('_size828_', '_size1920_');
  const get = async u => Buffer.from(await (await fetch(u, { headers: { 'User-Agent': 'NewsWeather-RetailOffers/1.0 (public offer preview)' } })).arrayBuffer());
  const small = await get(image), large = await get(big), file = path.join(dir, 'c.jpg');
  fs.writeFileSync(file, large);
  const t = Date.now(); const tsv = execFileSync('tesseract', [file, 'stdout', '--psm', '11', 'tsv'], { encoding: 'utf8', maxBuffer: 5e6, stdio: ['ignore', 'pipe', 'ignore'] });
  console.log('COVER', url, big, small.length, large.length, Date.now() - t);
  const words = tsv.split('\n').filter(l => l.startsWith('5\t') && l.split('\t')[11]?.trim()).map(l => l.split('\t').slice(2).join('\t')).join('\n');
  for (const part of gzipSync(words).toString('base64').match(/.{1,4000}/g)) console.log('TSV', part);
}
