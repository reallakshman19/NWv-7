// Offline only: measure a human source audit's effect on the real legacy pool.
// This must not be imported by the producer. Review labels are external test
// evidence, not a new source of live incident assignments.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {applyIncidentAuthority} from '../../src/services/insightIncidentAuthority.mjs';
import {selectDistinctIssues} from '../../src/services/insightIssuePresentation.mjs';

const [fixturePath,dir,edition]=process.argv.slice(2);
assert.ok(fixturePath&&dir&&edition,'usage: node replay-insight-source-audit.mjs AUDIT_JSON PUBLISHED_EDITION_DIR EDITION_SHA');
const fixture=JSON.parse(await readFile(fixturePath,'utf8'));
assert.equal(fixture.fixtureOnly,true);
assert.ok([fixture.baselineCommit,fixture.holdoutCommit].includes(edition),'edition is not registered as an audit fixture');
const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));
const file=manifest.candidatePool.file;
assert.match(file,/^candidates-[a-f0-9]{64}\.json$/u);
const bytes=await readFile(join(dir,file));
assert.equal('candidates-'+createHash('sha256').update(bytes).digest('hex')+'.json',file);
const pool=JSON.parse(bytes);
assert.equal(pool.referenceMs,manifest.referenceMs);
const rows=pool.stories;
const evidence=new Map(fixture.anchors.map(a=>[a.url,a]));
assert.equal(evidence.size,fixture.anchors.length);
const positives=new Set(['named','corroborated','reprint']);
const known=rows.filter(r=>evidence.has(r.anchorUrl));
const witnessed=known.filter(r=>positives.has(evidence.get(r.anchorUrl).evidenceTier));
const observed=new Set(witnessed.map(r=>r.anchorUrl));
const keys=new Set(known.map(r=>r.issueGroup||r.id));
const group=r=>r.issueGroup||r.id;
assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
const verified=rows.filter(r=>observed.has(r.anchorUrl)&&r.rankAnchors.every(a=>observed.has(a.url)));
if(edition===fixture.baselineCommit){
 assert.deepEqual(known.map(r=>[r.id,r.anchorUrl,r.detail,group(r)]),fixture.anchors.map(a=>[a.id,a.url,a.detail,a.group]),'baseline member ledger drifted');
}
assert.ok(fixture.negativeControls.every(n=>!observed.has(n.source)));
const hypothetical=applyIncidentAuthority(rows,{active:[{id:'offline-audit:legacy-incident',anchorUrls:verified.map(r=>r.anchorUrl),verifiedAnchorUrls:verified.map(r=>r.anchorUrl)}]});
const custody=r=>[r.id,r.anchorUrl,r.rankAnchors,r.memberUrls,r.detail];
assert.deepEqual(hypothetical.stories.map(custody),rows.map(custody));
const projections=new Map();
for(let i=0;i<rows.length;i++){
 const id=group(rows[i]);
 if(!keys.has(id))assert.equal(group(hypothetical.stories[i]),id,'unrelated issue group changed');
 if(!projections.has(id))projections.set(id,new Set());
 projections.get(id).add(group(hypothetical.stories[i]));
}
assert.ok([...projections.values()].every(set=>set.size===1),'audit projection split a legacy group');
const onTop=selectDistinctIssues(hypothetical.stories,manifest.stories.length);
const topHasAuditRow=s=>[s,...(s.alternateBriefings??[])].some(r=>evidence.has(r.anchorUrl));
const affectedGroupTop=s=>keys.has(group(s));
const held=[...new Set(known.filter(r=>!verified.includes(r)).map(group))];
const groupContainsUnaudited=[...keys].filter(key=>rows.some(r=>group(r)===key&&!evidence.has(r.anchorUrl)));
console.log(JSON.stringify({
 mode:'documented-review-counterfactual-not-production',edition,referenceMs:manifest.referenceMs,
 sourceBriefings:rows.length,auditedAnchors:known.length,verifiedExactAnchors:verified.length,
 heldReviewedGroups:held.length,reviewedGroupsWithUnauditedMembers:groupContainsUnaudited.length,
 before:{allGroups:new Set(rows.map(group)).size,affectedTopCards:manifest.stories.filter(affectedGroupTop).length},
 counterfactual:{allGroups:new Set(hypothetical.stories.map(group)).size,affectedTopCards:onTop.filter(topHasAuditRow).length},
 preserved:rows.length,productionChanged:false
},null,2));
