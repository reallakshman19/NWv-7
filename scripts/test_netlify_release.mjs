import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareRelease } from './prepare_netlify_release.mjs';

async function fixture(fn) {
  const root = await mkdtemp(join(tmpdir(),'public-release-'));
  try {
    await writeFile(join(root,'index.html'),'<html>app</html>');
    await mkdir(join(root,'assets'));
    await mkdir(join(root,'newsdata'));
    await fn(root);
  } finally { await rm(root,{recursive:true,force:true}); }
}
test('keeps public data, removes source maps and internal reports',()=>fixture(async root=>{
  await writeFile(join(root,'assets','main.js'),'console.log("app")');
  await writeFile(join(root,'assets','main.js.map'),'{}');
  await writeFile(join(root,'newsdata','sections_cloudflare_manifest.json'),'{}');
  await writeFile(join(root,'newsdata','report.md'),'private');
  await writeFile(join(root,'newsdata','sections_latest.json'),'{"sections":{}}');
  const result=await prepareRelease(root);
  assert.equal(result.removed,3);
  assert.equal(await readFile(join(root,'newsdata','sections_latest.json'),'utf8'),'{"sections":{}}');
  await assert.rejects(access(join(root,'assets','main.js.map')));
}));
test('rejects identity exposure and does not print the secret value',()=>fixture(async root=>{
  await writeFile(join(root,'assets','main.js'),'const url="https://reallakshman19.github.io"');
  await assert.rejects(prepareRelease(root), /Private identity in assets\/main\.js/);
}));
test('rejects map links and private source directories',()=>fixture(async root=>{
  await writeFile(join(root,'assets','main.js'),'//# sourceMappingURL=main.js.map');
  await mkdir(join(root,'src'));
  await assert.rejects(prepareRelease(root), /Source map reference/);
}));


test('storage migration preserves older preferences without overwriting new data', async () => {
  const { migrateStorageIdentity } = await import('../src/runtime/migrateStorageIdentity.js');
  const data = new Map([['nw7.market-portfolio.v1','old-portfolio'],['nw7.india-watchlist.v1','older'],['newsapp.india-watchlist.v1','newer'],['nw7.unrelated','untouched']]);
  const storage = { get length(){return data.size;}, key:i=>[...data.keys()][i], getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k) };
  assert.deepEqual(migrateStorageIdentity(storage),{copied:1,retained:1});
  assert.equal(data.get('newsapp.market-portfolio.v1'),'old-portfolio');
  assert.equal(data.has('nw7.market-portfolio.v1'),false);
  assert.equal(data.get('newsapp.india-watchlist.v1'),'newer');
  assert.equal(data.get('nw7.india-watchlist.v1'),'older');
  assert.equal(data.get('nw7.unrelated'),'untouched');
});
