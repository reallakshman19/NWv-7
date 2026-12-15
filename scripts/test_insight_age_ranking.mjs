import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {deriveEditorialAge} from './insight-story-first/editorial-age.mjs';
import {rankAgePenalty,orderAgeAdjustedIssues} from '../src/services/insightAgeRanking.mjs';
import {selectDistinctIssues} from '../src/services/insightIssuePresentation.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const evidence=read('benchmarks/insight/age-degradation-r01/provenance.json');
const load=(name,hash)=>{const b=readFileSync('benchmarks/insight/age-degradation-r01/'+name);assert.equal(createHash('sha256').update(b).digest('hex'),hash);return JSON.parse(b);};
const steady=load('native-steady.json',evidence.native.sha256),material=load('material-progression.json',evidence.material.sha256);
const policy=read('config/insight_ranked_briefing.json').ageDegradation,day=policy.dayHours*3600000;
const times=d=>d.days.flatMap(x=>x.angles.flatMap(a=>a.contributions.flatMap(c=>(c.sourceStatements||[]).map(s=>s.publishedAt))));
const epoch=Math.max(...times(steady)),materialEpoch=Math.max(...times(material));
const age=deriveEditorialAge(steady,epoch,policy);
const clock=age.lastMaterialAt??age.firstSourceAt;
test('C1 exact approved day boundaries: rank 1 -> 5.5 -> 10',()=>{
 assert.ok(Number.isFinite(clock));
 for(const [offset,expected] of [[0,0],[day-1,0],[day,4.5],[2*day-1,4.5],[2*day,9],[3*day,13.5],[4*day,18]])assert.equal(rankAgePenalty(age,clock+offset,policy).penalty,expected);
});
test('C2 repeated evaluation ages monotonically; no refresh-clock reset',()=>{
 assert.equal(age.lastMaterialAt,null);
 const later=deriveEditorialAge({...steady,rankedAt:epoch+2*day},epoch+2*day,policy);
 assert.deepEqual(later,age);assert.ok(rankAgePenalty(later,epoch+2*day,policy).penalty>=9);
});
test('C3 same report republished does not restart source age',()=>{
 const later=structuredClone(steady);const c=later.days.flatMap(d=>d.angles.flatMap(a=>a.contributions)).find(c=>c.sourceStatements?.length&&c.sources?.length);
 const st=c.sourceStatements.find(s=>c.sources.some(x=>x.url===s.url&&x.publishedAt===s.publishedAt)),at=epoch+day;
 c.sourceStatements.push({...st,publishedAt:at});c.sources.push({...c.sources.find(x=>x.url===st.url&&x.publishedAt===st.publishedAt),publishedAt:at});
 assert.deepEqual(deriveEditorialAge(later,at,policy),age);
});
test('C4 actual procedural progression restarts ageing at first source-backed change',()=>{
 const result=deriveEditorialAge(material,materialEpoch,policy);
 assert.ok(result.materialEvents.some(e=>e.kind==='reported-progression'));
 assert.ok(result.lastMaterialAt>result.firstSourceAt);
 assert.equal(rankAgePenalty(result,result.lastMaterialAt,policy).penalty,0);
 const later=deriveEditorialAge(material,materialEpoch+day,policy,{...material,editorialAge:result});
 assert.deepEqual(later,result);
});
test('C5 future and unscoped prior clock cannot restore stale priority',()=>{
 const prior={...steady,editorialAge:{firstSourceAt:epoch-100*day,lastMaterialAt:epoch+100*day,materialEvents:[]}};
 const carried=deriveEditorialAge(steady,epoch,policy,prior);
 assert.equal(carried.firstSourceAt,epoch-100*day);assert.equal(carried.lastMaterialAt,null);
 assert.deepEqual(deriveEditorialAge(steady,epoch,policy,{...prior,id:material.id}),age);
 assert.equal(rankAgePenalty({firstSourceAt:epoch+day},epoch,policy).penalty,18);
});
test('G1 real story identities and Main rank evidence are immutable during age ordering',()=>{
 const m=read('benchmarks/insight/age-degradation-r01/native-manifest.json'),r=m.stories.map((s,i)=>({...s,editorialAge:{firstSourceAt:i===0?epoch-2*day:epoch}}));
 const before=JSON.stringify(r),ranked=orderAgeAdjustedIssues(r,epoch,policy);
 assert.equal(JSON.stringify(r),before);assert.ok(ranked.findIndex(s=>s.id===r[0].id)>0);
 for(const s of ranked)assert.deepEqual(s.rankAnchors,r.find(x=>x.id===s.id).rankAnchors);
 assert.equal(selectDistinctIssues(ranked,10).length,new Set(r.map(x=>x.issueGroup||x.id)).size);
});
test('G2 personalization reuses age ordering and legacy editions stay unchanged',()=>{
 const m=read('benchmarks/insight/age-degradation-r01/native-manifest.json'),r=m.stories.map((s,i)=>({...s,editorialAge:{firstSourceAt:i===0?epoch-2*day:epoch}}));
 const reversed=[...r].reverse();assert.equal(orderAgeAdjustedIssues(reversed,epoch,null),reversed);
 const ranked=orderAgeAdjustedIssues(reversed,epoch,policy);
 assert.equal(ranked.find(s=>s.id===r[0].id).ageRanking.penalty,9);
 assert.ok(ranked.every((s,i)=>!i||s.ageRanking.adjustedRank>=ranked[i-1].ageRanking.adjustedRank));
});

// Same exact verified scope can change lead anchor when Main's order changes.
test('retention: anchor change within identical scope keeps original source clock',()=>{
 const prior={...steady,editorialAge:{...age,firstSourceAt:clock-2*day}};
 const anchor=steady.memberUrls.find(u=>u!==steady.anchorUrl);assert.ok(anchor);
 assert.equal(deriveEditorialAge({...steady,anchorUrl:anchor},epoch,policy,prior).firstSourceAt,clock-2*day);
});
