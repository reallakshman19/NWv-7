import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readPinnedReaderEdition} from './pinned-reader-edition.mjs';

test('pinned producer replay rejects a different reader edition or altered pool bytes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'pinned-reader-'));
 const authority={referenceMs:100,rankedAt:90,rankingPolicyVersion:'v1',preferenceFingerprint:'p'};
 const body=JSON.stringify({...authority,stories:[{id:'source-1'}]});
 const digest=createHash('sha256').update(body).digest('hex');
 const file='candidates-'+digest+'.json';
 const manifest={...authority,candidatePool:{file,count:1},stories:[{id:'source-1'}]};
 try{
  await writeFile(join(dir,file),body);
  await writeFile(join(dir,'manifest.json'),JSON.stringify(manifest));
   const pin={...authority,manifestSha256:createHash('sha256').update(JSON.stringify(manifest)).digest('hex')};
  const accepted=await readPinnedReaderEdition(dir,pin);
  assert.deepEqual(accepted.pool.stories,[{id:'source-1'}]);
  for(const key of Object.keys(authority)){
   await assert.rejects(()=>readPinnedReaderEdition(dir,{...pin,[key]:'different'}),/disagree/);
  }
  await writeFile(join(dir,'manifest.json'),JSON.stringify({...manifest,stories:[{id:'source-2'}]}));
  await assert.rejects(()=>readPinnedReaderEdition(dir,pin),/manifest hash drift/);
  await writeFile(join(dir,'manifest.json'),JSON.stringify(manifest));
  await writeFile(join(dir,file),body+' ');
  await assert.rejects(()=>readPinnedReaderEdition(dir,pin),/pool hash drift/);
  await writeFile(join(dir,'manifest.json'),JSON.stringify({...manifest,candidatePool:{file:'../'+file,count:1}}));
  await assert.rejects(()=>readPinnedReaderEdition(dir,authority));
 }finally{await rm(dir,{recursive:true,force:true});}
});
