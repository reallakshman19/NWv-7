import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { gzipSync } from 'node:zlib';
import { coversIn } from './retail-offers/collectStoreOffers.mjs';
const list = JSON.parse(fs.readFileSync('src/config/retailOfferSources.json', 'utf8')).storeLists[0];
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 2e7, stdio: ['ignore', 'pipe', 'ignore'] });
const html = run('python', ['scripts/retail-offers/read_public_page.py', list.url]);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c-')), f = n => path.join(dir, n);
const pack = (name, text) => { for (const part of gzipSync(text).toString('base64').match(/.{1,4000}/g)) console.log(name, part); };
for (const { url, image } of coversIn(html, list)) {
  const large = Buffer.from(await (await fetch(image.replace('_size828_', '_size1920_'), { headers: { 'User-Agent': 'NewsWeather-RetailOffers/1.0 (public offer preview)' } })).arrayBuffer());
  fs.writeFileSync(f('c.jpg'), large);
  console.log('COVER', url, image, large.length);
  const tsvA = run('tesseract', [f('c.jpg'), 'stdout', '--psm', '11', 'tsv']);
  run('convert', [f('c.jpg'), '-channel', 'G', '-separate', '-threshold', '58%', '-negate', f('g.png')]);
  const tsvB = run('tesseract', [f('g.png'), 'stdout', '--psm', '11', 'tsv']);
  const words = t => t.split('\n').filter(l => l.startsWith('5\t') && l.split('\t')[11]?.trim()).map(l => l.split('\t').slice(2).join('\t')).join('\n');
  pack('TSVB', words(tsvB));
  const lines = new Map();
  for (const l of words(tsvA).split('\n')) { const [b, p, n, , x, y, , h, c, t] = l.split('\t'); const k = [b, p, n].join('.'); lines.set(k, [...lines.get(k) || [], { x: +x, y: +y, h: +h, c: +c, t }]); }
  const out = [];
  for (const w of lines.values()) {
    const good = w.filter(v => v.c >= 80 && /^[A-Za-z][A-Za-z.'&]+$/.test(v.t));
    if (good.length < 2 || w[0].h > 34 || w[0].y < 380 || w[0].y > 1960) continue;
    const { x } = w[0], y = Math.min(...w.map(v => v.y)); const r = { name: w.map(v => `${v.t}~${Math.round(v.c)}`).join(' '), x, y };
    const read = (box, white) => { run('convert', [f('c.jpg'), '-crop', box, '+repage', ...(white ? ['-separate', '-evaluate-sequence', 'min', '-threshold', '60%', '-negate'] : ['-colorspace', 'Gray', '-threshold', '50%']), '-resize', '250%', '-bordercolor', 'white', '-border', '20', f('p.png')]);
      return run('tesseract', [f('p.png'), 'stdout', '--psm', '7', '-c', 'tessedit_char_whitelist=0123456789.', 'tsv']).split('\n').filter(l => l.startsWith('5\t')).map(l => l.split('\t').slice(10).join('~')).join(' '); };
    r.pill = read(`190x80+${x + 70}+${y - 118}`, true); r.wide = read(`260x80+${x + 70}+${y - 118}`, true); r.old = read(`140x44+${x + 48}+${y - 156}`, false);
    r.colour = run('convert', [f('c.jpg'), '-crop', `240x70+${x}+${y - 112}`, '+repage', '-resize', '1x1!', 'txt:-']).match(/#\w+/)?.[0];
    out.push(r);
  }
  pack('LINES', JSON.stringify(out));
}
