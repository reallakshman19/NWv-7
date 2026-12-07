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

test('finds case, spacing and encoded variants across markup, binary-like and generated asset surfaces',()=>fixture(async root=>{
  const fixtures = {
    'social.html':'<meta property="og:title" content="nW V\u20137">',
    'newsdata/data.json':'{"source":"%2572eallakshman19"}',
    'assets/legacy.js':'const value = "NW\\u0076_7";',
    'assets/opaque.bin':'\0Repository: NW - v . 7\0',
    'manifest.webmanifest':'{"name":"News","short_name":"NW&#x76; 7"}',
    'assets/inline.css':'body{background:url("data:text/html;base64,'+Buffer.from('reallakshman19').toString('base64')+'")}',
  };
  for(const [name,body] of Object.entries(fixtures))await writeFile(join(root,name),body);
  await assert.rejects(prepareRelease(root),error=>{
    for(const name of Object.keys(fixtures))assert.match(error.message,new RegExp(name.replace('.','\\.')));
    assert.doesNotMatch(error.message,/reallakshman19|NW\s*-\s*v/i);
    return true;
  });
}));
test('finds encoded mapping pointers and revisions but keeps ordinary content hashes',()=>fixture(async root=>{
  const digest='abcdef1234567890abcdef1234567890abcdef12';
  await writeFile(join(root,'assets','map-body.js'),'//# source\\u004dappingURL=some.js.map');
  await writeFile(join(root,'assets','trace.js'),'const release="'+digest+'"');
  await writeFile(join(root,'newsdata','valid.json'),JSON.stringify({fingerprint:'ba9a7414d618f6688a773e80810b1b3cf426f8d2b'}));
  await assert.rejects(prepareRelease(root,{revisions:[digest]}),error=>{
    assert.match(error.message,/Source map reference in assets\/map-body\.js/);
    assert.match(error.message,/Source revision in assets\/trace\.js/);
    assert.doesNotMatch(error.message,new RegExp(digest));
    assert.doesNotMatch(error.message,/valid\.json/);
    return true;
  });
}));
test('a private name in a directory or filename is not echoed back',()=>fixture(async root=>{
  await mkdir(join(root,'NW-v 7'));
  await writeFile(join(root,'assets','%72eallakshman19.cache'),'plain');
  await assert.rejects(prepareRelease(root),error=>{
    assert.equal((error.message.match(/Private identifier in an asset path/g)||[]).length,2);
    assert.doesNotMatch(error.message,/lakshman|NW-v/);
    return true;
  });
}));


const { migrateStorageIdentity } = await import('../src/runtime/migrateStorageIdentity.js');
function migrationStorage(entries){
  const data=new Map(entries);
  return {data,get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
test('storage migration recovers old-only portfolio and reconciles valid lists',()=>{
  const portfolio=JSON.stringify({version:1,revision:1,portfolios:[{id:'p',transactions:[{id:'t'}],manualPriceMarks:{}}]});
  const storage=migrationStorage([['nw7.market-portfolio.v1',portfolio],['nw7.india-watchlist.v1','["INFY"]'],['newsapp.india-watchlist.v1','["TCS"]'],['nw7.unrelated','untouched']]);
  assert.deepEqual(migrateStorageIdentity(storage),{copied:1,reconciled:1,retained:0,unavailable:false});
  assert.equal(storage.getItem('newsapp.market-portfolio.v1'),portfolio);
  assert.deepEqual(JSON.parse(storage.getItem('newsapp.india-watchlist.v1')),['TCS','INFY']);
  assert.equal(storage.getItem('nw7.market-portfolio.v1'),null);
  assert.equal(storage.getItem('nw7.unrelated'),'untouched');
  assert.deepEqual(migrateStorageIdentity(storage),{copied:0,reconciled:0,retained:0,unavailable:false});
});
test('storage migration preserves corrupt/conflicting records and V2 authority',()=>{
  const storage=migrationStorage([['nw7.market-saved-funds.v1','broken'],['newsapp.market-saved-funds.v1','[123456]'],['nw7.india-watchlist.v1','["INFY"]'],['newsapp.market-watchlist.v2','{"schemaVersion":2,"keys":[]}']]);
  assert.equal(migrateStorageIdentity(storage).retained,2);
  assert.equal(storage.getItem('nw7.market-saved-funds.v1'),'broken');
  assert.equal(storage.getItem('newsapp.market-saved-funds.v1'),'[123456]');
  assert.equal(storage.getItem('newsapp.india-watchlist.v1'),null);
  assert.equal(storage.getItem('nw7.india-watchlist.v1'),'["INFY"]');
});
test('portfolio migration preserves both conflicting revisions and recovers distinct portfolios',()=>{
  const portfolio=(id,tx)=>({version:1,revision:1,portfolios:[{id,transactions:[{id:tx}],manualPriceMarks:{}}]});
  const legacy=JSON.stringify(portfolio('p','old')),current=JSON.stringify(portfolio('p','new'));
  const storage=migrationStorage([['nw7.market-portfolio.v1',legacy],['newsapp.market-portfolio.v1',current]]);
  assert.equal(migrateStorageIdentity(storage).retained,1);
  assert.equal(storage.getItem('nw7.market-portfolio.v1'),legacy);
  assert.equal(storage.getItem('newsapp.market-portfolio.v1'),current);
  storage.setItem('nw7.market-portfolio.v1',JSON.stringify(portfolio('q','old')));
  assert.equal(migrateStorageIdentity(storage).reconciled,1);
  assert.deepEqual(JSON.parse(storage.getItem('newsapp.market-portfolio.v1')).portfolios.map(p=>p.id),['p','q']);
});
test('storage migration survives a write failure and resumes without duplicates',()=>{
  const storage=migrationStorage([['nw7.market-saved-funds.v1','[123456,234567]'],['newsapp.market-saved-funds.v1','[123456]']]);
  const write=storage.setItem;storage.setItem=()=>{throw Error('quota');};
  assert.equal(migrateStorageIdentity(storage).retained,1);
  assert.equal(storage.getItem('nw7.market-saved-funds.v1'),'[123456,234567]');
  storage.setItem=write;assert.equal(migrateStorageIdentity(storage).reconciled,1);
  assert.deepEqual(JSON.parse(storage.getItem('newsapp.market-saved-funds.v1')),[123456,234567]);
  assert.equal(migrateStorageIdentity(null).unavailable,true);
});

import { serveSections } from '../netlify/functions/sections-latest.mjs';
test('same-origin relay conceals the upstream and does not expose its response headers', async () => {
 const request = new Request('https://app.example.test/api/public/sections/latest?url=https://untrusted.example.test');
 let received;
 const result = await serveSections(request,{endpoint:'https://private.example.test/latest',fetcher:async (url,opts)=>{received=url.href;assert.equal(opts.redirect,'error');return new Response(JSON.stringify({sections:{top:[]}}),{headers:{'x-upstream':'private'}});}});
 assert.equal(received,'https://private.example.test/latest');
 assert.equal(result.status,200);assert.equal(result.headers.get('x-upstream'),null);assert.deepEqual(await result.json(),{sections:{top:[]}});
});
test('relay fails gracefully with no configuration and with upstream identity exposure', async () => {
 const request = new Request('https://app.example.test/api/public/sections/latest');
 assert.equal((await serveSections(request,{})).status,503);
 const result = await serveSections(request,{endpoint:'https://private.example.test/latest',fetcher:async()=>new Response(JSON.stringify({sections:{},source:'reallakshman19'}))});
 assert.equal(result.status,502);assert.doesNotMatch(await result.text(),/reallakshman19/);
});

test('relay rejects encoded owner/repository or source-map without echoing the response', async () => {
 const request = new Request('https://app.example.test/api/public/sections/latest');
 for (const marker of ['https://%72eallakshman19.example.test','NW\\u0076 - 7','//# sourceMappingURL=/assets/main.js.map']) {
   const result=await serveSections(request,{endpoint:'https://private.example.test/latest',fetcher:async()=>new Response(JSON.stringify({sections:{top:[]},marker}))});
   assert.equal(result.status,502);
   assert.deepEqual(await result.json(),{code:'live_source_invalid'});
 }
});
test('same-origin relay preserves genuine attribution and links byte-for-byte',async()=>{
 const request=new Request('https://app.example.test/api/public/sections/latest');
 const body=JSON.stringify({sections:{top:[{title:'Weather update',source:'Example Publisher',url:'https://publisher.example/weather?place=town'}]}, contentHash:'52c7b01efc1d'});
 const result=await serveSections(request,{endpoint:'https://private.example.test/latest',fetcher:async()=>new Response(body)});
 assert.equal(result.status,200);
 assert.equal(await result.text(),body);
});
