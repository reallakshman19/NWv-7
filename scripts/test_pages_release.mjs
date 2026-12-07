import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readEntryPath, verifyServedOnce } from './verify_pages_release.mjs';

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
