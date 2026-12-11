import fs from 'node:fs';
import path from 'node:path';
import {describe,it,expect} from 'vitest';
import {normalizeRawStories} from '../adapters/insightNormalizeRows.js';
import {runInsightPipeline,DEFAULT_CONFIG} from '../insight/src/index.ts';
import {buildEventBriefings} from './insightEventBriefing.js';
import {editorialStoryAngles,principalStoryAngleEvidence,readerAngleEvidence} from './insightOverviewIntelligence.js';
import {editorialEvidenceFor} from './insightEditorialBrief.js';
const files=process.env.INSIGHT_AUDIT_EDITIONS?.split(':').filter(Boolean)||['public/newsdata/insight_latest.json'];
const norm=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
describe('Actual publication editorial thread projection',()=>{
 for(const file of files)it('replays '+path.basename(file),async()=>{
  const publication=JSON.parse(fs.readFileSync(file,'utf8'));
  const reference=Math.max(...publication.stories.map(row=>Number(row.publishedAt)||0));
  const normalized=await normalizeRawStories(publication.stories,'now',DEFAULT_CONFIG,reference);
  const result=await runInsightPipeline(async slot=>slot==='now'?normalized:[],DEFAULT_CONFIG,new Map(),undefined,undefined,{referenceMs:reference});
  const events=buildEventBriefings(result);
  // Select multi-report stories for an association stress test, not an accuracy sample.
  const selected=events.filter(event=>event.lead?.url).sort((a,b)=>b.reports.filter(r=>!r.hidden).length-a.reports.filter(r=>!r.hidden).length).slice(0,30);
  const sourceRows=[],groupsOut=[];let associations=0,angleAssociations=0;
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
   groupsOut.push({eventId:event.id,headline:event.headline,visible:visible.length,principal:principalStoryAngleEvidence(event),groups:groups.map(g=>({occurrence:g.occurrence,relation:g.relation,label:g.evidence.label,reportIds:g.rows.map(x=>x.row.id)}))});
   sourceRows.push({eventId:event.id,headline:event.headline,reports:visible.map(r=>({id:r.id,title:r.title,excerpt:r.excerpt,url:r.url,publishedAt:r.publishedAt,occurrenceAnchorId:r.occurrenceAnchorId,threadReference:r.threadReference}))});
  }
  const edges=(result.relatedOccurrences||[]).filter(e=>e.relation==='thread').map(e=>({leftId:e.leftId,rightId:e.rightId,leftParentId:e.leftParentId,rightParentId:e.rightParentId,relation:e.relation}));
  const metrics={file,fetchedAt:publication.fetchedAt,records:publication.stories.length,events:events.length,selected:selected.length,associations,angleAssociations,threadEdges:edges.length};
  console.log('INS_ANGLE_THREAD_REPLAY '+JSON.stringify(metrics));
  if(process.env.INSIGHT_ANGLE_ARTIFACT_DIR){
    const dir=process.env.INSIGHT_ANGLE_ARTIFACT_DIR;fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'thread-'+publication.fetchedAt+'.json'),JSON.stringify({metrics,groups:groupsOut},null,2));
    // Keep source-only handover separate from producer classifications.
    fs.writeFileSync(path.join(dir,'thread-source-'+publication.fetchedAt+'.json'),JSON.stringify({fetchedAt:publication.fetchedAt,edges,stories:sourceRows},null,2));
  }
 },120000);
});
