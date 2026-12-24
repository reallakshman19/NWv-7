/**
 * Market_B is private: it runs on the owner's PC and its data may not reach the public site.
 * This check reads the code, and the public build when there is one.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const files = folder => fs.readdirSync(path.join(ROOT, folder), { recursive: true, withFileTypes: true }).filter(item => item.isFile()).map(item => path.relative(ROOT, path.join(item.parentPath, item.name)).replaceAll('\\', '/'));

test('only the Market(Desktop) page leads to Market(Desktop) code, and only when the build says so', () => {
  // Tests may name these files. They are in no build.
  const callers = files('src').filter(file => /(?<!\.test)\.jsx?$/.test(file) && !file.startsWith('src/market-b/')).filter(file => /['"][^'"]*market-b\//.test(read(file)));
  assert.deepEqual(callers, ['src/pages/MarketBPage.jsx']);
  const page = read('src/pages/MarketBPage.jsx');
  assert.match(page, /import\.meta\.env\.VITE_MARKET_B === '1' \? lazy\(\(\) => import\('\.\.\/market-b\/MarketB\.jsx'\)\) : null/);
  assert.equal(page.match(/import\(/g).length, 1); assert.doesNotMatch(page, /from ['"][^'"]*market-b/);
  assert.match(read('src/config/navigation.js'), /VITE_MARKET_B === '1' \? \[\{ path: '\/market-b'/);
});

test('the public build holds none of it', { skip: !fs.existsSync(path.join(ROOT, 'dist', 'index.html')) && 'no build here' }, () => {
  const signs = /\/api\/mb\/v1|X-Market-B|127\.0\.0\.1:4310|api\.upstox\.com|react-grid-layout|tv-lightweight-charts/;
  const found = files('dist').filter(file => /\.(?:js|css|html|json|webmanifest)$/.test(file)).filter(file => signs.test(read(file)));
  assert.deepEqual(found, []);
});

test('the program listens to this PC only, and the token has no way into the repository', () => {
  assert.match(read('market-b/server/config.mjs'), /export const HOST = '127\.0\.0\.1'/);
  assert.match(read('market-b/server/server.mjs'), /\.listen\(port, HOST/);
  assert.match(read('.gitignore'), /^dist$/m);
  const texts = [...files('market-b/server'), ...files('src/market-b')].map(file => [file, read(file)]);
  assert.deepEqual(texts.filter(([, text]) => /eyJ[\w-]{20,}\./.test(text)).map(([file]) => file), [], 'a real token looks like this');
});

test('the page never asks an outside address itself', () => {
  for (const file of files('src/market-b')) for (const [url] of read(file).matchAll(/https?:\/\/[^\s'"`)]+/g)) assert.fail(`${file} names ${url}`);
});
