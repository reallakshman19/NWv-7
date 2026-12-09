import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readEntryPath, verifyServedOnce } from './verify_pages_release.mjs';
import { needsPublication, SNAPSHOTS, verifyDataOnce } from './pages_data_release.mjs';

const file='assets/index-And783.js', bytes='console.log("release")';
const sha=createHash('sha256').update(bytes).digest('hex');
const html=(entry=file, script='./'+entry)=>'<meta name="nw-app-build" content="'+entry+'"><script type="module" src="'+script+'"></script>';

test('accepts the generated relative Pages module, not a top-level or conflicting asset',()=>{
 assert.equal(readEntryPath(html()),file);
 assert.throws(()=>readEntryPath(html(file,'/'+file)),/not relative/);
 assert.throws(()=>readEntryPath(html(file,'./assets/index-Different.js')),/not relative/);
 assert.throws(()=>readEntryPath(html('../assets/index-And783.js')),/not relative/);
});

test('checks that served index and JS bytes match under the project prefix',async()=>{
 const visited=[];
 await verifyServedOnce('https://owner.example/project/',file,sha,async(url,opts)=>{
   visited.push(url.pathname);
   assert.equal(opts.redirect,'error');
   return new Response(visited.length===1?html():bytes);
 });
 assert.deepEqual(visited,['/project/','/project/'+file]);
});

test('detects old deployments and changed bytes behind a valid asset name',async()=>{
 await assert.rejects(verifyServedOnce('https://owner.example/project/',file,sha,async()=>new Response(html('assets/index-Old.js'))),/expected release/);
 let reads=0;
 await assert.rejects(verifyServedOnce('https://owner.example/project/',file,sha,async()=>new Response(++reads===1?html():'wrong bytes')),/do not match/);
});

test('only a valid unchanged live receipt can skip a Pages data build', async () => {
 const base = 'https://owner.example/project/';
 const input = 'a'.repeat(64);
 const snapshotHashes = Object.fromEntries(SNAPSHOTS.map(file => [file, sha]));
 const receipt = { version: 1, input, snapshots: snapshotHashes };
 assert.equal(await needsPublication(base, input, async url => {
   assert.equal(url.pathname, '/project/pages-data-receipt.json');
   return Response.json(receipt);
 }), false);
 assert.equal(await needsPublication(base, 'b'.repeat(64), async () => Response.json(receipt)), true);
 assert.equal(await needsPublication(base, input, async () => new Response('', { status: 404 })), true);
 assert.equal(await needsPublication(base, input, async () => Response.json({ input })), true);
});

test('Pages data verification detects old receipts and stale content individually', async () => {
 const base = 'https://owner.example/project/';
 const input = 'a'.repeat(64);
 const receipt = { version: 1, input, snapshots: Object.fromEntries(SNAPSHOTS.map(file => [file, sha])) };
 const live = async url => url.pathname.endsWith('/pages-data-receipt.json') ? Response.json(receipt) : new Response(bytes);
 await verifyDataOnce(base, input, live);
 await assert.rejects(verifyDataOnce(base, 'b'.repeat(64), live), /older data receipt/);
 await assert.rejects(verifyDataOnce(base, input, async url =>
   url.pathname.endsWith('/breaking_latest.json') ? new Response('old') : live(url)), /breaking_latest.json/);
});

// Keep configuration fingerprint tests on the existing Pages test path.
import './test_pages_release_inputs.mjs';
