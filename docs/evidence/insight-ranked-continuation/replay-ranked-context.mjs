import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const imports=p=>import(pathToFileURL(path.resolve(p)));
const {applyIncidentAuthority}=await imports('src/services/insightIncidentAuthority.mjs');
const {selectDistinctIssues}=await imports('src/services/insightIssuePresentation.mjs');
const {projectExactIncidentAttachments}=await imports('src/services/newsIntelligence/exactIncidentAttachment.mjs');
const {projectInsightFreshness}=await imports('src/services/newsIntelligence/insightFreshness.mjs');
const d='/tmp/combo-proof/', p=d+'pinned/', j=p=>JSON.parse(fs.readFileSync(p,'utf8')), hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const m=j(p+'manifest.json'), pkg=j(p+m.candidatePool.file), rows=pkg.stories, rankLedger=j(d+'data/insight-story-first/rank-ledger.json').editions;
const input=j(d+'reviewed-input.json'), {seed,claims,reviewedDelta:change,observation}=input;
assert.equal(hash(fs.readFileSync(p+'manifest.json')),'1f1f1d4ec22f8e92daa7134a4b160fca1a64d71209f3d592436cb0c50ad78cfd');
assert.equal(m.referenceMs,1797553947769);
assert.deepEqual(selectDistinctIssues(rows,10).map(x=>x.id),m.stories.map(x=>x.id));
const byId=new Map(rows.map(r=>[r.id,r])), byUrl=new Map(rows.map(r=>[r.anchorUrl,r]));
const prior=JSON.stringify(rows), anchorSlots=[2,3,5,7,8,10], six=anchorSlots.map(i=>m.stories[i-1]);
const nominatedGroups=new Set(six.map(x=>x.issueGroup)), cohort=rows.filter(r=>nominatedGroups.has(r.issueGroup)), cohortSet=new Set(cohort.map(x=>x.id));
assert.equal(rows.length,119);assert.equal(cohort.length,26);
const sameTopic=x=>cohortSet.has(x.id)||/\b(?:asansol mine|bengal (?:coal )?mine (?:blast|explosion)|chinakuri)\b/i.test(x.title);
const exact=(a,c,referenceMs)=>projectExactIncidentAttachments({authority:a,claims:c,referenceMs});
const correct=exact([seed],claims,observation);
const old=exact([seed],claims,m.referenceMs);
assert.equal(old.attachments.length,0);
const sample=claims.find(x=>x.reportId===change.updateUrl);
assert.ok(sample);
assert.equal(exact([seed],[{...sample,unitId:'no-2'}],observation).attachments.length,0);
assert.equal(exact([seed],[{...sample,occurrenceDate:'1958-09-26'}],observation).attachments.length,0);
const byGroup=new Map([...nominatedGroups].map(g=>[g,cohort.filter(r=>r.issueGroup===g)]));
const urls=correct.attachments.map(a=>a.reportId);
const reg=(id,urls)=>({active:[{id,anchorUrls:urls,verifiedAnchorUrls:urls}]});
const archived=applyIncidentAuthority(rows,reg(seed.incidentId,old.attachments.map(a=>a.reportId)));
const sourceBacked=applyIncidentAuthority(rows,reg(seed.incidentId,urls));
const groupBreakdown=[...byGroup].map(([g,rs])=>({publishedSlot:m.stories.findIndex(s=>s.issueGroup===g)+1,candidates:rs.length,covered:rs.filter(s=>urls.includes(s.anchorUrl)).length}));
const structure=applyIncidentAuthority(rows,reg('custody-only-not-evidence',cohort.flatMap(r=>[r.anchorUrl,...r.rankAnchors.map(a=>a.url)])));
const structureTop=selectDistinctIssues(structure.stories,10);
const merged=structureTop.find(x=>x.issueGroup==='custody-only-not-evidence');
assert.ok(merged);
const referenced=[merged,...merged.alternateBriefings];
assert.deepEqual(referenced.map(x=>x.id).sort(),cohort.map(x=>x.id).sort());
function custody(rs){
 const categories={url:new Set(),alternate:new Set(),detail:new Set(),revision:new Set(),historic:new Set(),claim:new Set(),context:new Set(),union:new Set()};
 for(const r of rs){
  const x=j(p+r.detail); categories.detail.add(x.id+':'+hash(fs.readFileSync(p+r.detail)));
  for(const u of x.memberUrls??[])categories.url.add(u);
  for(const row of r.alternateBriefings??[])categories.alternate.add(row.id);
  for(const n of x.revisions??[])categories.revision.add(hash(JSON.stringify(n)));
  for(const n of x.historicalRankEvidence??[])categories.historic.add(hash(JSON.stringify(n)));
  for(const day of x.days??[])for(const angle of day.angles??[])for(const cl of angle.contributions??[]){
    const claim=hash(JSON.stringify(cl));categories.claim.add(claim);categories.context.add(x.id+':'+day.day+':'+angle.label+':'+claim);
    if(/trade unions demand|AITUC|CITU|strict action against/i.test(cl.text??''))categories.union.add(claim);
  }
 }
 return categories;
}
const before=custody(cohort), rendered=custody(referenced), visibleSix=custody(six), leadOnly=custody([merged]);
for(const [k,x] of Object.entries(before)){if(k==='alternate')continue;assert.deepEqual([...x].sort(),[...rendered[k]].sort(),k+' lost');}
assert.ok(visibleSix.union.size>0);
assert.ok([...visibleSix.alternate].every(id=>referenced.some(x=>x.id===id)));
assert.ok([...visibleSix.context].every(id=>rendered.context.has(id)));
assert.equal(JSON.stringify(rows),prior);
const marketGuard=projectInsightFreshness({ranked:rows,rankLedger,referenceMs:m.referenceMs});
const delta=(prior,after)=>prior.totalReported!==after.totalReported&&after.totalReported-prior.totalReported===after.locatedInLatestOperation-prior.locatedInLatestOperation;
assert.ok(delta(change.before,change.after));
assert.ok(!delta(change.after,change.repeated));
const receipt={anchorUrl:change.anchorUrl,updateUrl:change.updateUrl,eventId:change.eventId,firstReportedAt:change.after.publishedAt,observedAt:change.observedAt};
const pair=[byUrl.get(change.anchorUrl),byUrl.get(change.updateUrl)];
const eligible=(referenceMs,verifiedUpdates,ranked=pair)=>projectInsightFreshness({ranked,rankLedger,referenceMs,verifiedUpdates,limit:10});
const positive=eligible(observation,[receipt]), early=eligible(m.referenceMs,[receipt]), repeat=eligible(observation,[]);
const decision=(q,u)=>q.decisions.find(x=>x.anchorUrl===u);
assert.equal(decision(positive,change.anchorUrl).reason,'verified-material-update');
assert.equal(decision(positive,change.anchorUrl).selectedUrl,change.updateUrl);
assert.equal(decision(early,change.anchorUrl).reason,'invalid-update-clock-or-event');
assert.equal(decision(repeat,change.anchorUrl).reason,'no-verified-update');
const aged=eligible(receipt.firstReportedAt+24*3600000+1,[receipt]);assert.equal(decision(aged,change.anchorUrl).reason,'update-outside-24h');
const conflict=eligible(observation,[receipt],pair.map((x,i)=>i===1?{...x,eventId:'unrelated-event'}:x));assert.equal(decision(conflict,change.anchorUrl).reason,'conflicting-event');
const separateProof=eligible(observation,[receipt],sourceBacked.stories);
 // Experimental row-scoped overlay: verified rows move, but their
 // unverified legacy siblings retain their original issue and evidence.
 const exactUrls=new Set(urls);
 const exactScopedRows=new Set(rows.filter(r=>[r.anchorUrl,...r.rankAnchors.map(a=>a.url)].every(u=>exactUrls.has(u))).map(r=>r.id));
 const selective=rows.map(r=>exactScopedRows.has(r.id)?{...r,issueGroup:seed.incidentId,episodeId:seed.incidentId}:r);
 const selectiveRanked=selectDistinctIssues(selective,10);
 const selectiveFresh=eligible(observation,[receipt],selective);
 const selectiveCard=selectiveRanked.find(r=>r.issueGroup===seed.incidentId);
 const reached=[selectiveCard,...selectiveCard.alternateBriefings];assert.deepEqual(reached.map(r=>r.id).sort(),[...exactScopedRows].sort());
 const unresolved=cohort.filter(r=>!exactScopedRows.has(r.id));
 for(const r of unresolved)assert.equal(selective.find(x=>x.id===r.id),r);

const structureFresh=eligible(observation,[receipt],structure.stories);
const counts=x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,v.size]));
const frame=ranked=>({cards:ranked.length,asansolCards:ranked.filter(sameTopic).length,rankedIds:ranked.map(x=>x.id),
 matchingPublishedCohortCards:ranked.filter(s=>cohortSet.has(s.id)).length});
const latestLead=selectiveFresh.stories.find(r=>r.issueGroup===seed.incidentId);
assert.ok(latestLead&&latestLead.id);
const onCard=new Set([latestLead.id,...(latestLead.alternateBriefings??[]).map(r=>r.id)]);
const missingContext=[...exactScopedRows].filter(id=>!onCard.has(id));
const summary=r=>({id:r.id,title:r.title,detail:r.detail,anchorUrl:r.anchorUrl,dayCount:r.dayCount,reportCount:r.reportCount,
 sourceDisposition:'verified-incident-history',rankEligibility:false,authorityVote:false,mayBridge:false});
const restored=selectiveFresh.stories.map(r=>r===latestLead?{...r,alternateBriefings:[...(r.alternateBriefings??[]),...missingContext.map(id=>summary(byId.get(id)))]}:r);
const stitched=restored.find(r=>r.id===latestLead.id);
const heldBefore=custody([latestLead,...(latestLead.alternateBriefings??[])]);
const heldAfter=custody([stitched,...stitched.alternateBriefings]);
for(const key of ['detail','url','revision','historic','claim','context','union'])assert.deepEqual([...heldAfter[key]].sort(),[...custody(reached)[key]].sort());
assert.deepEqual(restored.map(r=>r.id),selectiveFresh.stories.map(r=>r.id),'context transfer cannot adjust rankings');
assert.ok(stitched.alternateBriefings.every(x=>!unresolved.some(y=>y.id===x.id)));
assert.equal(restored.filter(sameTopic).length,1);
const combinedDisplayCustody={lead:latestLead.id,atRanking:counts(heldBefore),afterContextRestoration:counts(heldAfter),linksRestored:missingContext.length,
 rankOrderUnchanged:true,excludedBriefingIds:unresolved.map(x=>x.id)};
const stitchedOutput={rankedIds:restored.map(x=>x.id),incidentLeadId:stitched.id,briefingRefs:[stitched,...stitched.alternateBriefings].map(x=>({id:x.id,detail:x.detail,contextOnly:x.id!==stitched.id}))};
fs.writeFileSync(d+'ndtv-private-stitched-index.json',JSON.stringify(stitchedOutput,null,2)+'\n');
const result={combinedDisplayCustody,mode:'reviewed-prospective-and-structural-control-not-publication',edition:{referenceMs:m.referenceMs,manifestSha256:hash(fs.readFileSync(p+'manifest.json')),briefings:rows.length},
 sourceBacked:{archivedAttachments:old.attachments.length,prospectiveAttachments:correct.attachments.length,groupBreakdown,
  originalProjection:archived.presentation,projection:sourceBacked.presentation,top:frame(selectDistinctIssues(sourceBacked.stories,10)),afterFreshness:frame(separateProof.stories)},
 selectivePrototype:{proofMode:'move only individually exact rows, independently retain unresolved groups',
  eligiblePromotions:exactScopedRows.size,unresolved:unresolved.map(r=>({id:r.id,url:r.anchorUrl,detail:r.detail})),
  withoutFreshness:frame(selectiveRanked),withFreshness:frame(selectiveFresh.stories),verifiedStoryCustody:counts(custody(reached))},
 custodyOnly:{proofOfSourceIdentity:false,forcedCohort:cohort.length,top:frame(structureTop),afterFreshness:frame(structureFresh.stories),
  baselineSix:counts(visibleSix),allCohortBefore:counts(before),retained:counts(rendered),leadOnly:counts(leadOnly),
  proof:referenced.map(x=>({id:x.id,detail:x.detail,sha256:hash(fs.readFileSync(p+x.detail))})),
  unresolvedSurfacesAfterBackfill:structureTop.filter(s=>sameTopic(s)&&!cohortSet.has(s.id)).map(s=>({id:s.id,detail:s.detail}))},
 continuation:{alreadyRankedOnOwn:!positive.stories.some(s=>s.anchorUrl===change.anchorUrl)&&positive.stories.some(s=>s.anchorUrl===change.updateUrl),
 firstRankAgeHours:(observation-(rankLedger.find(x=>x.rows.some(y=>y.url===change.anchorUrl))?.rankedAt??0))/3600000,
 decision:decision(positive,change.anchorUrl).reason,archiveCutoff:decision(early,change.anchorUrl).reason,repeat:decision(repeat,change.anchorUrl).reason,
 aged:decision(aged,change.anchorUrl).reason,wrongIncident:decision(conflict,change.anchorUrl).reason,details:change},
 originalMarketGuard:{top:frame(marketGuard.stories)},baseline:frame(m.stories),heldInputControls:input.held,unchangedCandidateIds:true,unchangedCandidateContents:true,mainWrite:false,published:false};
fs.writeFileSync(d+'combined-receipt.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
