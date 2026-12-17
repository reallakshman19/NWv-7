// Exact reader input for isolated producer replay. This is not a publication input.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {selectDistinctIssues} from '../../src/services/insightIssuePresentation.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function readPinnedReaderEdition(dir,authority){
 const bytes=await readFile(join(dir,'manifest.json'));
 assert.match(authority.manifestSha256??'',/^[a-f0-9]{64}$/u,'Independently pinned manifest SHA256 required');
 assert.equal(sha(bytes),authority.manifestSha256,'Pinned manifest hash drift');
 const manifest=JSON.parse(bytes);
 for(const key of ['referenceMs','rankedAt','rankingPolicyVersion','preferenceFingerprint'])
  assert.ok(authority[key]!==undefined&&manifest[key]===authority[key],'Reader edition and producer disagree on '+key);
 const file=manifest.candidatePool?.file;
 assert.match(file??'',/^candidates-[a-f0-9]{64}\.json$/u);
 const raw=await readFile(join(dir,file));
 assert.equal(file,'candidates-'+sha(raw)+'.json','Reader pool hash drift');
 const pool=JSON.parse(raw);
 for(const key of ['referenceMs','rankingPolicyVersion','preferenceFingerprint'])assert.equal(pool[key],manifest[key]);
 assert.equal(pool.stories.length,manifest.candidatePool.count);
 assert.equal(new Set(pool.stories.map(s=>s.id)).size,pool.stories.length);
 assert.ok(Array.isArray(manifest.stories)&&manifest.stories.length>0);
 const rebuilt=selectDistinctIssues(pool.stories,manifest.stories.length);
 assert.deepEqual(rebuilt.map(r=>[r.id,r.detail]),manifest.stories.map(r=>[r.id,r.detail]),'Pinned pool does not reproduce original ranked cards');
 return {manifest,pool,manifestSha256:sha(bytes)};
}
