import {describe,it,expect} from 'vitest';
import {normalizeDetail,DETAIL_CHUNK} from './detailContract.js';
import {topStoryAuditRow,insightParentAuditRow} from './rankingAudit.js';
import {compactInsightSelection} from './insightSelectionAudit.js';
describe('bounded ranking audit rows',()=>{
it('strips raw identifiers, article body and arbitrary numeric fields',()=>{const detail=normalizeDetail({kind:'top-candidate',rows:Array.from({length:50},()=>({ordinal:1,title:'private',recordDigest:'a'.repeat(64),values:{rawScore:3,privateValue:4},contributions:{freshness:2},reasons:['outside_display_limit','https://private']}))});expect(detail.rows).toHaveLength(DETAIL_CHUNK);expect(detail.rows[0]).toMatchObject({recordDigest:null,values:{rawScore:3},reasons:['outside_display_limit']});expect(detail.rows[0]).not.toHaveProperty('title');});
it('preserves actual base score, contributions and final selected position',()=>{const row=insightParentAuditRow({finalParentScore:0.8,weakTree:false,debug:{postTreeQualityDiagnostics:{postTreeQualityScore:0.9,angleBonus:0.1},rankingFormulaDiagnostics:{contributionBreakdown:[{key:'impactScore',weightedContribution:0.2}]}}},3,1);expect(row.values).toMatchObject({baseScore:0.8,postTreeScore:0.9,authoritativeRank:4,selectedRank:1});expect(row.contributions).toMatchObject({impactScore:0.2,angleBonus:0.1});});
it('preserves rejected candidate reasons without reranking',()=>{const row=topStoryAuditRow({_topStoryRank:{score:12,normalizedScore:.3,scoreBreakdown:{contributions:{freshness:4}}}},{finalDisposition:'REJECTED_BY_ADMISSION',terminalReasonCode:'below_primary_threshold'},0);expect(row.disposition).toBe('REJECTED_BY_ADMISSION');expect(row.reasons[0]).toBe('below_primary_threshold');});
});

it('projects exactly the journal rows needed by each capture mode without cloning unselected parent graphs',()=>{
 const ranked=Array.from({length:550},(_,i)=>({parentId:'p'+i,finalParentScore:i/550,childStoryIds:['secret'],debug:{rankingFormulaDiagnostics:{contributionBreakdown:[{key:'impactScore',weightedContribution:.2}]},postTreeQualityDiagnostics:{postTreeQualityScore:.3}},unselectedRawGraph:{body:'not-for-journal'}}));
 const event={phase:'selection',ranked,topParents:[ranked[2]],excludedEvidence:new Map([['private-id',{reason:'TIER_D_EXCLUDED'}]]),inputCount:600,dedupedCount:550,eligibleCount:549};
 for(const limit of [0,120,480]){
  const projected=compactInsightSelection(event,limit);
  expect(projected).toMatchObject({rankedCount:550,outputCount:1,inputCount:600,normalizedCount:549,duplicateCount:50,rejectedCount:1,invalid:false});
  expect(projected.parentRows).toHaveLength(limit);expect(projected.exclusionRows).toHaveLength(limit?1:0);
  expect(projected).not.toHaveProperty('ranked');expect(projected).not.toHaveProperty('excludedEvidence');
  expect(JSON.stringify(projected)).not.toContain('not-for-journal');
  if(limit)expect(projected.parentRows[2]).toEqual(insightParentAuditRow(ranked[2],2,1));
 }
});
