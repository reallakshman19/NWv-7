// Offline assertion against two outputs from the same production source edition.
// Pass the legacy and candidate directories containing manifest.json and its pool.
// Does not fetch, regenerate, publish, or promote any data.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

const roots=process.argv.slice(2);
assert.equal(roots.length,2,'usage: node check-insight-presentation-partitions.mjs BASELINE_DIR CANDIDATE_DIR');
const read=async root=>{
 const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
 const file=manifest.candidatePool?.file;
 assert.match(file,/^candidates-[0-9a-f]{64}\.json$/u);
 const bytes=await readFile(join(root,file));
 assert.equal(file,'candidates-'+createHash('sha256').update(bytes).digest('hex')+'.json');
 const pool=JSON.parse(bytes);
 assert.equal(pool.referenceMs,manifest.referenceMs);
 assert.equal(pool.stories.length,manifest.candidatePool.count);
 return {manifest,pool};
};
const [before,after]=await Promise.all(roots.map(read));
for(const key of ['referenceMs','rankedAt','preferenceFingerprint','rankingPolicyVersion','rankCoverage']){
 assert.deepEqual(after.manifest[key],before.manifest[key],`not an exact edition comparison: ${key}`);
}
assert.equal(before.manifest.incidentAuthority,undefined,'baseline must run with grouping off');
assert.equal(after.manifest.incidentAuthority?.mode,'source-supported','on path is unset or fell back');
const prior=before.pool.stories,next=after.pool.stories;
assert.equal(next.length,prior.length);
assert.equal(new Set(prior.map(r=>r.id)).size,prior.length,'duplicate briefing IDs');
const custody=r=>[r.id,r.anchorUrl,r.rankAnchors,r.memberUrls,r.detail];
assert.deepEqual(next.map(custody),prior.map(custody),'briefing order or source custody changed');
const group=r=>r.issueGroup||r.id;
const actual=new Map();
for(const [i,baseline] of prior.entries()){
 const old=group(baseline), id=group(next[i]);
 if(!actual.has(old))actual.set(old,new Set());
 actual.get(old).add(id);
}
assert.equal([...actual.values()].filter(groups=>groups.size>1).length,0,'legacy presentation groups fractured');
const oldCount=actual.size,newCount=new Set(next.map(group)).size;
assert.ok(newCount<=oldCount,'source-supported grouping increased total issue groups');
console.log(JSON.stringify({referenceMs:before.manifest.referenceMs,briefings:prior.length,legacyGroups:oldCount,candidateGroups:newCount,fracturedGroups:0,authority:after.manifest.incidentAuthority},null,2));
