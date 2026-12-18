import fs from 'node:fs';
import {publisherHeadlineBody} from '../insight/src/cluster/publisherHeadline.js';
import {beforeAll,describe,it,expect} from 'vitest';
import {normalizeRawStories} from '../adapters/insightNormalizeRows.js';
import {runInsightPipeline,DEFAULT_CONFIG} from '../insight/src/index.ts';
import {applyTierCFallback} from '../insight/src/pipeline/normalize.ts';
import {accumulateEventEmbedding,normalizeEventEmbedding} from '../insight/src/pipeline/eventIntelligence.ts';
import {buildEventBriefings,filterBriefings,insightEvidenceRevisionSignature} from './insightEventBriefing.js';
import {catalogParents,selectInsightLane} from './insightEventCatalog.js';
import {isInsightReportCurrent} from './insightRetention.js';
import {reconcileStoryRegistry} from './insightStoryRegistry.js';
import {createEditorialViewProjection,editorialEvidenceFor,storyAngleHistory,cleanSourceText} from './insightEditorialBrief.js';
import {compactStoryTimeline,principalStoryAngle,principalStoryAngleEvidence,readerAngleEvidence} from './insightOverviewIntelligence.js';
import {conciseInsightBrief,selectInsightHeroMedia} from './insightReaderPresentation.js';
import {indexPublishedInsightMedia} from './insightPublishedMedia.js';
import {supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
import {editorialClaimKey} from '../insight/src/cluster/sourceAssertion.js';

// Verify direct source custody independently of registry output. Lineage keys
// include aliases, while a directed witness requires a current visible source.
function assertRegistryThreadCustody(result,clock){
 const registry=reconcileStoryRegistry(result,null,clock);
 const byParent=new Map(registry.records.map(row=>[row.parentId,row]));
 const parents=new Map(catalogParents(result).map(parent=>[parent.parentId,parent]));
 const eligible=row=>Boolean(row&&isInsightReportCurrent(row,clock)&&!result.excludedEvidence?.has(row.id)&&(!result.eligibleStoryIds?.has||result.eligibleStoryIds.has(row.id)));
 const validUrl=row=>{try{const url=new URL(row.canonicalUrl||row.url);return /^https?:$/.test(url.protocol)&&!url.username&&!url.password;}catch{return false;}};
 const visible=(row,parent)=>Boolean(row&&parent&&[...(parent.clusterStoryIds||[]),...(parent.childStoryIds||[])].includes(row.id)&&!(parent.hiddenDuplicateIds||[]).includes(row.id));
 const receipt={checked:0,excluded:0,unrepresented:0,reasons:{},examples:[]},failures=[];
 for(const edge of result.relatedOccurrences||[]){
  if(edge.relation!=='thread'||edge.leftParentId===edge.rightParentId)continue;
  const left=byParent.get(edge.leftParentId),right=byParent.get(edge.rightParentId);
  const source=result.storiesById.get(edge.leftId),target=result.storiesById.get(edge.rightId),parent=parents.get(edge.leftParentId);
  if(!left||!right||!left.keys.includes('id:'+edge.leftId)||!right.keys.includes('id:'+edge.rightId)){receipt.unrepresented++;continue;}
  const reasons=[];
  if(!eligible(source)||!eligible(target))reasons.push('ineligible-time-or-evidence');
  if(!validUrl(source)||!validUrl(target))reasons.push('invalid-source-url');
  if(source?.parentId!==edge.leftParentId||target?.parentId!==edge.rightParentId)reasons.push('superseded-parent-edge');
  if(!visible(source,parent))reasons.push('non-visible-source-member');
  // An explicit current report-to-report reference can independently establish
  // the same witness even when the catalog-level edge has been superseded.
  const direct=source?.threadReference?.relation==='thread'&&source.threadReference.anchorReportId===edge.rightId&&eligible(source)&&eligible(target)&&validUrl(source)&&validUrl(target)&&visible(source,parent)&&source.id!==target.id;
  const expected=!reasons.length||direct;
  const witness=left.threadWitnesses.find(w=>w.current.reportId===edge.leftId&&w.other.reportId===edge.rightId);
  if(expected){
   receipt.checked++;
   if(!witness||!left.refs.includes('id:'+edge.rightId)||left.id===right.id||witness.current.url!==new URL(source.canonicalUrl||source.url).href||witness.other.url!==new URL(target.canonicalUrl||target.url).href)failures.push({edge,reasons,expected:'direct source witness',actual:witness||null});
  }else{
   receipt.excluded++;
   for(const reason of reasons)receipt.reasons[reason]=(receipt.reasons[reason]||0)+1;
   if(receipt.examples.length<8)receipt.examples.push({leftId:edge.leftId,rightId:edge.rightId,reasons});
   if(witness)failures.push({edge,reasons,expected:'no ineligible direct witness',actual:witness});
  }
 }
 console.log('INS_R14_TYPED_EDGE_COUNT '+JSON.stringify(receipt));
 expect(failures).toEqual([]);
 return receipt;
}

let result, events, normalized;
beforeAll(async()=>{
  const edition=JSON.parse(fs.readFileSync('public/newsdata/insight_latest.json','utf8'));
  const reference=Math.max(...edition.stories.map(row=>Number(row.publishedAt)||0));
  normalized=await normalizeRawStories(edition.stories,'now',DEFAULT_CONFIG,reference);
  result=await runInsightPipeline(async slot=>slot==='now'?normalized:[],DEFAULT_CONFIG,new Map(),undefined,undefined,{referenceMs:reference});
  events=buildEventBriefings(result);
},120000);
describe('INS-R01 complete event intelligence catalog, actual host edition',()=>{
  it('exposes all ranked parents once without altering the featured contract',()=>{
    expect(result.rankedParents.length).toBeGreaterThan(result.parents.length);
    expect(events.length).toBe(result.rankedParents.length);
    expect(new Set(events.map(row=>row.id)).size).toBe(events.length);
    expect(selectInsightLane(events,'briefing',false).map(row=>row.id)).toEqual(result.parents.map(row=>row.parentId));
  });
  it('retains duplicate provenance separately from eligible ranking records',()=>{
    expect(result.reportLineage.length).toBeGreaterThan(0);
    for(const edge of result.reportLineage){
      expect(result.eligibleStoryIds.has(edge.id)).toBe(false);
      if(edge.state==='resolved'){
        expect(result.storiesById.get(edge.survivorId)?.parentId).toBe(edge.parentId);
        const alias=events.find(row=>row.id===edge.parentId)?.reports.find(row=>row.id===edge.id);
        expect(alias?.hidden).toBe(true);
        expect(alias?.survivorId).toBe(edge.survivorId);
      }
    }
  });
  it('discovers a real nonfeatured event and keeps local filtering pure',()=>{
    const event=events.find(row=>!row.featured&&row.headline);
    expect(event).toBeTruthy();
    const signature=insightEvidenceRevisionSignature(result);
    const found=filterBriefings(selectInsightLane(events,'briefing',true),event.headline,'','','rank');
    expect(found.some(row=>row.id===event.id)).toBe(true);
    expect(insightEvidenceRevisionSignature(result)).toBe(signature);
  });
  it('only exposes attributed developments and preserves source categories/place metadata',()=>{
    for(const event of selectInsightLane(events,'developments',false)){
      expect(Boolean(event.development||event.correction||event.reportedChanges.length)).toBe(true);
      for(const change of event.reportedChanges){
        expect(event.reports.some(row=>row.id===change.source.id&&!row.hidden&&row.url===change.source.url)).toBe(true);
        expect(change.source.title).toContain(change.excerpt);
        expect(change.source.publishedAt).toBeGreaterThan(0);
      }
    }
    for(const event of events)for(const report of event.reports.filter(row=>!row.hidden)){
      if(report.category)expect(event.categories).toContain(report.category);
      for(const place of report.places)expect(event.places).toContain(place);
    }
  });
  it('keeps real cross-parent typed edges in the registry without inheriting occurrence identity',()=>{
    assertRegistryThreadCustody(result,Math.max(...normalized.map(row=>row.publishedAt)));
  });
  it('retains positive directed thread witnesses from the previously passing actual edition',async()=>{
    const edition=JSON.parse(fs.readFileSync('benchmarks/insight/age-degradation-r01/registry-positive-20261215.json','utf8'));
    const reference=Math.max(...edition.stories.map(row=>Number(row.publishedAt)||0));
    const actual=await normalizeRawStories(edition.stories,'now',DEFAULT_CONFIG,reference);
    const replay=await runInsightPipeline(async slot=>slot==='now'?actual:[],DEFAULT_CONFIG,new Map(),undefined,undefined,{referenceMs:reference});
    const receipt=assertRegistryThreadCustody(replay,Math.max(...actual.map(row=>row.publishedAt)));
    expect(receipt.checked).toBeGreaterThan(0);
  },120000);
  it('uses one occurrence evidence projection for overview and history without repeating the lead',()=>{
    let checked=0,additional=0;
    for(const event of events.filter(event=>event.lead?.url).slice(0,60)){
      const view=createEditorialViewProjection(event),groups=view.occurrenceAngles;
      const primary=view.brief.primary,data=editorialEvidenceFor(event.lead);
      const covered=new Set([...data.titleClaims,...data.excerptClaims.filter(c=>primary.sentences.includes(c.scope)||primary.context.includes(c.span))].map(editorialClaimKey));
      for(const angle of view.angles){
        expect(covered.has(angle.key)).toBe(false);
        expect(angle.contribution.row.occurrenceAnchorId).toBe(event.lead.occurrenceAnchorId);
        expect(angle.contribution.claim.span).toContain(angle.contribution.text);
        additional++;
      }
      const continuity={id:event.id,observations:[]};
      expect(storyAngleHistory(event,continuity,new Map([[event.id,event]]),view)).toEqual(storyAngleHistory(event,continuity,new Map([[event.id,event]])));
      expect(view.occurrenceAngles).toBe(groups);
      for(const row of view.synthesis.matching){
        expect(row.id).not.toBe(event.lead.id);
        expect(row.hidden).toBe(false);
        expect(row.occurrenceAnchorId).toBe(event.lead.occurrenceAnchorId);
        expect(event.reports.some(report=>report.id===row.id&&report.url===row.url)).toBe(true);
      }
      const visible=event.reports.filter(row=>!row.hidden);
      for(let i=1;i<visible.length;i++)expect(visible[i-1].publishedAt||0).toBeGreaterThanOrEqual(visible[i].publishedAt||0);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    console.log('INS_R14_READER_PROJECTION '+JSON.stringify({checked,additional}));
  });
  it('preserves the exact source for the publisher-masthead market headline',async()=>{
    const archive=JSON.parse(fs.readFileSync('benchmarks/insight/fixtures/legacy-reader-edition-2026-12-11.json','utf8'));
    const reference=Math.max(...archive.stories.map(row=>Number(row.publishedAt)||0));
    const actual=await normalizeRawStories(archive.stories,'now',DEFAULT_CONFIG,reference);
    const replay=await runInsightPipeline(async slot=>slot==='now'?actual:[],DEFAULT_CONFIG,new Map(),undefined,undefined,{referenceMs:reference});
    const event=buildEventBriefings(replay).find(item=>item.id==='cluster_b39467ee8857aba0');
    expect(event).toBeTruthy();expect(event.lead.id).toBe('b39467ee8857aba0');
    expect(event.leadMatchesHeadline).toBe(true);
    expect(publisherHeadlineBody(event.lead)).toBe(event.headline);
    expect(event.lead.title).not.toBe(event.headline);
    expect(principalStoryAngle(event)).toBe('Market movement');
  },120000);
  it('projects twenty actual event overviews with source-backed labels and publication timeline',()=>{
    const chosen=events.filter(event=>event.lead?.url).slice(0,20);
    expect(chosen).toHaveLength(20);
    let findings=0,entries=0,labels=0,relatedPhotos=0,photos=0;const labelBases={},timelineLabelBases={},findingLabelBases={},unresolved=[],angleAudit=[];
    const media=indexPublishedInsightMedia(JSON.parse(fs.readFileSync('public/newsdata/sections_latest.json','utf8')));
    for(const event of chosen){
      const brief=conciseInsightBrief(event,createEditorialViewProjection(event),2),timeline=compactStoryTimeline(event,3);
      const angle=principalStoryAngleEvidence(event);expect(principalStoryAngle(event)).toBeTruthy();
      labelBases[angle.basis]=(labelBases[angle.basis]||0)+1;
      const audit={id:event.id,reportId:event.lead.id,sourceUrl:event.lead.url,sourceTitle:event.lead.title,headline:event.headline,label:angle.label,basis:angle.basis,scope:angle.scope||null,source:event.lead.publisher};
      angleAudit.push(audit);if(['Other reporting','Related reporting','Reported action'].includes(angle.label))unresolved.push(audit);
      if(angle.scope)expect(cleanSourceText(angle.sourceContext?event.lead.excerpt:event.headline).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()).toContain(cleanSourceText(angle.scope).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim());
      if(!['Other reporting','Related reporting','Reported action'].includes(principalStoryAngle(event)))labels++;
      const photo=selectInsightHeroMedia(event,result.retentionReferenceMs,media);
      if(photo){photos++;expect(event.reports.some(row=>row.id===photo.id&&row.url===photo.url&&!row.hidden)).toBe(true);if(photo.imageRelatedCoverage){relatedPhotos++;expect(photo.occurrenceAnchorId).toBe(event.lead.occurrenceAnchorId);expect(photo.title===event.lead.title||editorialEvidenceFor(photo).titleClaims.some(c=>editorialEvidenceFor(event.lead).titleClaims.some(a=>supportsEditorialClaim(a,c)))).toBe(true);}}
      expect(brief.lead.length+brief.highlights.length).toBeLessThanOrEqual(2);
      findings+=brief.lead.length+brief.highlights.length;entries+=timeline.length;
      for(const item of [...brief.lead,...brief.highlights]){const angle=item.angleEvidence;expect(angle.label).toBe(item.angle);if(angle.scope)expect(cleanSourceText(item.text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()).toContain(cleanSourceText(angle.scope).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim());findingLabelBases[angle.basis]=(findingLabelBases[angle.basis]||0)+1;expect(item.angle).toBeTruthy();expect(event.reports.some(row=>row.id===item.source.id&&row.url===item.source.url&&!row.hidden)).toBe(true);expect(cleanSourceText(item.source.title+' '+item.source.excerpt)).toContain(item.text);}
      expect(timeline.length).toBeLessThanOrEqual(3);
      expect(new Set(timeline.map(({row,text})=>JSON.stringify([row.occurrenceAnchorId||row.id,text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()]))).size).toBe(timeline.length);
      for(let i=0;i<timeline.length;i++){const {row,text}=timeline[i];const angle=readerAngleEvidence(row,text);timelineLabelBases[angle.basis]=(timelineLabelBases[angle.basis]||0)+1;if(angle.scope)expect(cleanSourceText(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()).toContain(cleanSourceText(angle.scope).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim());expect(event.reports.some(report=>report.id===row.id&&report.url===row.url&&!report.hidden)).toBe(true);expect(row.publishedAt).toBeGreaterThan(0);expect((row.title+' '+row.excerpt).includes(text)).toBe(true);if(i)expect(timeline[i-1].row.publishedAt).toBeGreaterThanOrEqual(row.publishedAt);}
    }
    console.log('INS_UI_CONTINUOUS_OVERVIEWS',JSON.stringify({stories:chosen.length,findings,entries,labels,labelBases,timelineLabelBases,findingLabelBases,photos,relatedPhotos}));
    console.log('INS_UI_ANGLE_AUDIT',JSON.stringify({angleAudit,unresolved}));
  });
  it('accumulates actual article vectors without normalization bias',()=>{
    const vectors=normalized.map(row=>row.embedding).filter(row=>row.length>0).slice(0,12);
    expect(vectors.length).toBeGreaterThan(2);
    const sum=vectors.reduce(accumulateEventEmbedding,[]);
    const expected=vectors[0].map((_,i)=>vectors.reduce((total,row)=>total+row[i],0));
    expect(sum).toEqual(expected);
    const reversed=normalizeEventEmbedding([...vectors].reverse().reduce(accumulateEventEmbedding,[]));
    normalizeEventEmbedding(sum).forEach((value,i)=>expect(value).toBeCloseTo(reversed[i],10));
  });
});

// Actual archive source rows; controlled parent/occurrence assignments isolate
// eligibility, rather than treating a producer label as independent truth.
it('applies fallback within the occurrence, not a different development in the parent',async()=>{
 const source=JSON.parse(fs.readFileSync('benchmarks/insight/source-tier-fallback/dec10-occurrence-fallback.json','utf8'));
 const ids=['1c6052730417afe4','28363fc12fbc6d0a'];
 const selected=ids.map(id=>source.stories.find(row=>row.id===id));
 expect(selected.every(Boolean)).toBe(true);
 const rows=await normalizeRawStories(selected,'now',DEFAULT_CONFIG,Number(source.fetchedAt));
 const high=rows.find(row=>row.id===ids[0]),low=rows.find(row=>row.id===ids[1]);
 expect(high?.sourceTier).toBe('A');expect(low?.sourceTier).toBe('C');
 const parentId='controlled:'+high.id, cfg={...DEFAULT_CONFIG,TIER_C_FALLBACK:true};
 // Keep the real source identities; explicitly control the domain so this
 // assertion isolates occurrence membership from the existing diversity policy.
 const a={...high,parentId,occurrenceAnchorId:high.id,sourceContentDomain:'general'};
 const b={...low,parentId,occurrenceAnchorId:low.id,sourceContentDomain:'general'};
 expect(applyTierCFallback([a,b],cfg).map(row=>row.id)).toEqual(ids);
 const competing={...b,occurrenceAnchorId:a.occurrenceAnchorId};
 expect(applyTierCFallback([a,competing],cfg).map(row=>row.id)).toEqual([a.id]);
 expect(applyTierCFallback([a,{...competing,sourceContentDomain:'business'}],cfg).map(row=>row.id)).toEqual(ids);
 expect(applyTierCFallback([a,competing],{...cfg,TIER_C_FALLBACK:false}).map(row=>row.id)).toEqual(ids);
});
