import fs from 'node:fs';
import path from 'node:path';
import {describe,it,expect} from 'vitest';
import {normalizeRawStories} from '../adapters/insightNormalizeRows.js';
import {runInsightPipeline,DEFAULT_CONFIG} from '../insight/src/index.ts';
import {buildEventBriefings} from './insightEventBriefing.js';
import {readerDetailEvidence} from './insightReaderDetails.js';
import {reportedContextRole,reportedSequence} from './insightStoryContext.js';
import {extractReportedChanges} from './insightClaimTransitions.js';
import {reportedStageProgressions} from './insightStoryProgression.js';
import {buildStoryBriefing} from './insightStoryBriefing.js';
import {createEditorialViewProjection,storyAngleHistory,compareStoryAngleHistory} from './insightEditorialBrief.js';
import {conciseInsightBrief} from './insightReaderPresentation.js';
import {reconcileStoryRegistry} from './insightStoryRegistry.js';
import {editorialStoryAngles,principalStoryAngleEvidence} from './insightOverviewIntelligence.js';
const files=process.env.INSIGHT_AUDIT_EDITIONS?.split(':').filter(Boolean)||['public/newsdata/insight_latest.json'];
const norm=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
describe('Actual publication editorial thread projection',()=>{
 for(const file of files)it('replays '+path.basename(file),async()=>{
  const publication=JSON.parse(fs.readFileSync(file,'utf8'));
  const reference=Math.max(...publication.stories.map(row=>Number(row.publishedAt)||0));
  const normalized=await normalizeRawStories(publication.stories,'now',DEFAULT_CONFIG,reference);
  const result=await runInsightPipeline(async slot=>slot==='now'?normalized:[],DEFAULT_CONFIG,new Map(),undefined,undefined,{referenceMs:reference});
  result.storyRegistry=reconcileStoryRegistry(result,null,reference);
  const events=buildEventBriefings(result),eventsById=new Map(events.map(event=>[event.id,event]));
  // Select multi-report stories for an association stress test, not an accuracy sample.
  const selected=events.filter(event=>event.lead?.url).sort((a,b)=>b.reports.filter(r=>!r.hidden).length-a.reports.filter(r=>!r.hidden).length).slice(0,30);
  const sourceRows=[],groupsOut=[],briefings=[];let associations=0,angleAssociations=0;
  const digestMetrics={briefings:0,withAngles:0,withSignificance:0,withDevelopments:0,withHistory:0,withSequences:0,withProgressions:0,progressions:0,angles:0,significance:0,developments:0,history:0,sequences:0,withDisplayedContext:0,withDisplayedSequence:0,withDetails:0,details:0};
  for(const event of selected){
   const visible=event.reports.filter(row=>!row.hidden&&row.url&&row.title),byId=new Map(visible.map(row=>[row.id,row]));
   associations+=visible.length;
   const groups=editorialStoryAngles(event),seen=new Set();
   for(const group of groups){
    expect(group.rows.length).toBeGreaterThan(0);
    for(const {row,evidence} of group.rows){
     expect(byId.get(row.id)?.url).toBe(row.url);
     expect(group.occurrence).toBe(row.occurrenceAnchorId||'report:'+row.id);
     expect(group.relation==='same-occurrence').toBe(Boolean(event.lead?.occurrenceAnchorId&&row.occurrenceAnchorId===event.lead.occurrenceAnchorId));
     expect(seen.has(row.id)).toBe(false);seen.add(row.id);angleAssociations++;
     if(evidence.scope)expect(norm(row.title+' '+(row.excerpt||row.summary||''))).toContain(norm(evidence.scope));
    }
   }
   const projection=createEditorialViewProjection(event);
   const compact=conciseInsightBrief(event,projection,2);
   const displayedFindings=[...compact.lead,...compact.highlights];
   const shown=displayedFindings.map(item=>item.text);
   const shownSources=[...displayedFindings.map(item=>({row:item.source,text:item.text})),...(event.leadMatchesHeadline?[{row:event.lead,text:event.headline}]:[])];
   if(shownSources.some(item=>reportedContextRole(item.row,item.text)))digestMetrics.withDisplayedContext++;
   if(shownSources.some(item=>reportedSequence(item.row,item.text)))digestMetrics.withDisplayedSequence++;
   const historyChanges=compareStoryAngleHistory(storyAngleHistory(event,event.continuity,eventsById,projection));
   const digest=buildStoryBriefing(event,{limit:2,continuity:event.continuity,eventsById,shown,shownSources,historyChanges});
   digestMetrics.briefings++;
   const details=digest.angles.filter(item=>item.role==='reported-detail');
   digestMetrics.details+=details.length;if(details.length)digestMetrics.withDetails++;
   expect(digest.history.every((item,index)=>!index||digest.history[index-1].row.publishedAt>=item.row.publishedAt)).toBe(true);
   const original=new Set([event.headline,...shown].map(norm)),displayed=new Set();
   const earlier=new Set([...digest.developments,...digest.progressions].filter(item=>item.before).map(item=>norm(item.before.text)));
   for(const item of [...digest.angles,...digest.significance,...digest.sequences,...digest.history])expect(earlier.has(norm(item.text))).toBe(false);
   for(const item of digest.history)expect(Number.isFinite(Number(item.row.publishedAt))&&Number(item.row.publishedAt)>0).toBe(true);
   for(const name of ['angles','significance','developments','progressions','sequences','history']){
    const items=digest[name];expect(items.length).toBeLessThanOrEqual(2);
    digestMetrics[name]+=items.length;
    if(items.length)digestMetrics['with'+name[0].toUpperCase()+name.slice(1)]++;
    for(const item of items){
     expect(norm(item.row.title+' '+(item.row.excerpt||''))).toContain(norm(item.text));
     expect(item.row.hidden).not.toBe(true);
     if(name!=='history'){
      if(item.role==='reported-comparison'){
       expect(historyChanges.some(c=>c.after.row.id===item.row.id&&c.after.row.url===item.row.url&&norm(c.after.text)===norm(item.text)&&c.before.row.id===item.before?.row.id&&!c.after.relatedOnly&&!c.before.relatedOnly)).toBe(true);
      }else expect(byId.get(item.row.id)?.url).toBe(item.row.url);
      expect(displayed.has(norm(item.text))).toBe(false);displayed.add(norm(item.text));
     }
     if(name==='angles'||name==='significance'||name==='sequences')expect(original.has(norm(item.text))).toBe(false);
     if(item.role==='reported-detail'){expect(name).toBe('angles');expect(readerDetailEvidence(item.row,item.text)?.label).toBe(item.detail.label);}
     if(name==='significance'){expect(item.relation).toBe('same-occurrence');expect(reportedContextRole(item.row,item.text)?.id).toBe(item.context.id);}
     if(name==='progressions'){expect(item.role).toBe('reported-stage-progression');expect(reportedStageProgressions(event).some(p=>p.before.row.id===item.before?.row.id&&p.after.row.id===item.row.id)).toBe(true);}
     if(name==='sequences'){expect(item.relation).toBe('same-occurrence');expect(reportedSequence(item.row,item.text)?.scope).toBe(item.sequence.scope);expect(item.before).toBeUndefined();}
     if(name==='history'){expect(item.relation).toBe('related-coverage');expect(byId.has(item.row.id)).toBe(false);}
     if(item.before){if(item.role!=='reported-comparison')expect(byId.get(item.before.row.id)?.url).toBe(item.before.row.url);expect(norm(item.before.row.title+' '+(item.before.row.excerpt||''))).toContain(norm(item.before.text));expect(item.before.row.publishedAt).toBeLessThan(item.row.publishedAt);expect(item.before.row.url).not.toBe(item.row.url);}
    }
   }
   expect(digest.developments.length+digest.progressions.length+digest.sequences.length).toBeLessThanOrEqual(2);
   briefings.push({id:event.id,headline:event.headline,findings:shownSources.map(item=>({id:item.row.id,url:item.row.url,text:item.text,publishedAt:item.row.publishedAt})),digest:Object.fromEntries(['angles','significance','developments','progressions','sequences','history'].map(name=>[name,digest[name].map(item=>({id:item.row.id,url:item.row.url,text:item.text,relation:item.relation,role:item.role,publishedAt:item.row.publishedAt,historyRelation:item.historyRelation,detail:item.detail?.label,before:item.before&&{id:item.before.row.id,text:item.before.text,publishedAt:item.before.row.publishedAt,url:item.before.row.url}}))]))});
   groupsOut.push({eventId:event.id,headline:event.headline,visible:visible.length,principal:principalStoryAngleEvidence(event),groups:groups.map(g=>({occurrence:g.occurrence,relation:g.relation,label:g.evidence.label,reportIds:g.rows.map(x=>x.row.id)}))});
   sourceRows.push({eventId:event.id,headline:event.headline,reports:visible.map(r=>({id:r.id,title:r.title,excerpt:r.excerpt,url:r.url,publishedAt:r.publishedAt,occurrenceAnchorId:r.occurrenceAnchorId,threadReference:r.threadReference}))});
  }
  const positiveControls=[];
  for(const event of events){
   if(positiveControls.length>=5)break;
   const changes=event.reportedChanges;
   if(!event.leadMatchesHeadline||!changes.length)continue;
   const digest=buildStoryBriefing(event,{limit:2});
   if(event.correction)continue;
   expect(digest.developments.length).toBeGreaterThan(0);
   for(const item of digest.developments)expect(changes.some(c=>c.source.id===item.row.id&&norm(c.excerpt)===norm(item.text))||event.development?.after?.source?.id===item.row.id).toBe(true);
   positiveControls.push(event.id);
  }
  const actualSourceControls=publication.stories.filter(row=>extractReportedChanges([{...row,excerpt:row.summary}]).length).length;
  console.log('INS_STORY_CHANGE_CONTROLS '+JSON.stringify({observed:positiveControls.length,availableSourceRecords:actualSourceControls,eventIds:positiveControls}));
  const edges=(result.relatedOccurrences||[]).filter(e=>e.relation==='thread').map(e=>({leftId:e.leftId,rightId:e.rightId,leftParentId:e.leftParentId,rightParentId:e.rightParentId,relation:e.relation}));
  const metrics={file,fetchedAt:publication.fetchedAt,records:publication.stories.length,events:events.length,selected:selected.length,associations,angleAssociations,threadEdges:edges.length};
  console.log('INS_ANGLE_THREAD_REPLAY '+JSON.stringify(metrics));
  console.log('INS_STORY_BRIEFING_REPLAY '+JSON.stringify({...metrics,...digestMetrics}));
  if(process.env.INSIGHT_ANGLE_ARTIFACT_DIR){
    const dir=process.env.INSIGHT_ANGLE_ARTIFACT_DIR;fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'thread-'+publication.fetchedAt+'.json'),JSON.stringify({metrics,groups:groupsOut},null,2));
    fs.writeFileSync(path.join(dir,'briefings-'+publication.fetchedAt+'.json'),JSON.stringify({metrics:digestMetrics,briefings},null,2));
    // Keep source-only handover separate from producer classifications.
    fs.writeFileSync(path.join(dir,'thread-source-'+publication.fetchedAt+'.json'),JSON.stringify({fetchedAt:publication.fetchedAt,edges,stories:sourceRows},null,2));
  }
 },120000);
});
