// Real GitHub HTTPS through the production relay handler. No fake HTTP or deploy.
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {relay} from '../cloudflare/freshness-relay/src/index.mjs';
import {SHARED_PUBLICATION_PATHS} from '../src/utils/publicationPathRegistry.js';
import assert from 'node:assert/strict';
const env={...process.env,GITHUB_REF:process.env.RECOVERY_TARGET_REF};
const origin=env.ALLOWED_ORIGINS;
if(!origin||origin.includes(','))throw Error('one explicit probe origin required');
const root='https://relay-probe.invalid/';
const request=(path,options={})=>relay(new Request(new URL(path,root),{headers:{Origin:origin},...options}),env);
const start=performance.now();
const manifest=await request('publication-manifest.json');
assert.equal(manifest.status,200);assert.equal(manifest.headers.get('access-control-allow-origin'),origin);
const edition=await manifest.json(),rows=[];
for(const path of SHARED_PUBLICATION_PATHS){
 const r=await request('edition/'+edition.revision+'/'+path);
 assert.equal(r.status,200,path);assert.equal(r.headers.get('access-control-allow-origin'),origin,path);
 const bytes=Buffer.from(await r.arrayBuffer());
 const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(blob,edition.files[path].blob,path);assert.equal(bytes.length,edition.files[path].size,path);
 JSON.parse(bytes.toString('utf8'));rows.push({path,bytes:bytes.length,blob});
}
assert.equal((await request('newsdata/secret.json')).status,404);
assert.equal((await request('publication-manifest.json',{headers:{Origin:'https://unapproved-origin.invalid'}})).status,403);
assert.equal((await request('publication-manifest.json',{method:'POST'})).status,405);
console.log('RELAY_ACTUAL_PUBLICATION '+JSON.stringify({scope:'production relay handler with real GitHub HTTPS, not deployed Cloudflare',revision:edition.revision,paths:rows.length,wallMs:performance.now()-start,rows,negativeCases:3}));
