import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const root=await mkdtemp(join(tmpdir(),'insight-ledger-'));
const run=()=>JSON.parse(execFileSync(process.execPath,['scripts/publish_insight_story_first_ledger.mjs','--store',root],{encoding:'utf8'}).trim());
const read=async path=>JSON.parse(await readFile(join(root,path),'utf8'));
try{
  const first=run(),before=await read('manifest.json');
  assert.ok(first.ledger.urls>0&&first.index.computed===first.ledger.urls);
  assert.ok(before.shards.length>0);
  for(const file of [...before.shards,before.index])assert.ok((await read(file)));
  const second=run(),after=await read('manifest.json');
  assert.equal(second.index.computed,0);
  assert.equal(second.index.reused,first.ledger.urls);
  assert.equal(before.index,after.index);
  assert.deepEqual(before.shards,after.shards);
  const files=await readdir(root);
  assert.ok(files.every(f=>f==='manifest.json'||after.shards.includes(f)||f===after.index));
  console.log(JSON.stringify({first,second,shards:after.shards.length,manifestReplay:'pass'}));
}finally{await rm(root,{recursive:true,force:true});}
