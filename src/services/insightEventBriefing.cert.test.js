import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {buildEventBriefings, resolveBriefingSelection, filterBriefings, insightEvidenceRevisionSignature} from './insightEventBriefing.js';
import {extractReportedChanges} from './insightClaimTransitions.js';
import {readExplicitChangeContributions} from '../insight/src/cluster/sourceAssertion.js';
import {isGenericPublisherPage} from '../insight/src/cluster/eventOccurrenceIdentity.ts';
const files=fs.readdirSync('public/newsdata').filter(name=>/^insight_\d{4}-\d\d-\d\d\.json$/.test(name)).sort().slice(-3);
const snapshots=files.map(name=>JSON.parse(fs.readFileSync('public/newsdata/'+name,'utf8')));
const latest=JSON.parse(fs.readFileSync('public/newsdata/insight_latest.json','utf8'));
const rows=[...snapshots,latest].flatMap(s=>s.stories||[]);
const pool=[...new Map(rows.map(row=>[row.id,row])).values()];
const sample=latest.stories.filter(row=>row.id && row.title).slice(0,15);
const makeResult=(members,id='candidate')=>({parents:[{parentId:id,canonicalHeadline:members[0].title,clusterStoryIds:members.map(r=>r.id),childStoryIds:members.slice(1).map(r=>r.id),hiddenDuplicateIds:[]}],storiesById:new Map(members.map(row=>[row.id,row]))});
describe('INS-R01 actual source-record evidence projection',()=>{
  it('retains all original record references and never equates named publishers with attributed agency origins',()=>{
    expect(sample.length).toBe(15);
    const [event]=buildEventBriefings(makeResult(sample));
    expect(event.reports.length).toBe(sample.length);
    for(const row of event.reports){
      const original=sample.find(s=>s.id===row.id);
      expect(row.title).toBe(original.title.trim());
      expect(row.url).toBeTruthy();
      expect(row.excerpt).toBe((original.summary||'').trim());
    }
    expect(event.originCount).toBeLessThanOrEqual(event.visibleCount);
    expect(event.unknownOriginCount).toBe(event.reports.filter(r=>!r.attributedOrigin).length);
  });
  it('recognizes observed NDTV navigation rows, leaves other publisher text available',()=>{
    const nav=pool.filter(row=>/^Latest News, India News, Breaking News, Business, Bollywood, Cricket, Videos & Photos - NDTV$/i.test(row.title));
    expect(nav.length).toBeGreaterThan(0);
    for(const row of nav)expect(isGenericPublisherPage(row)).toBe(true);
    expect(sample.some(row=>!isGenericPublisherPage(row))).toBe(true);
  });
  it('retains membership across a parent ID change and refuses ambiguous reassignment',()=>{
    const [before]=buildEventBriefings(makeResult(sample.slice(0,5),'old'));
    const [after]=buildEventBriefings(makeResult(sample.slice(0,6),'new'));
    const [other]=buildEventBriefings(makeResult(sample.slice(3,8),'other'));
    expect(resolveBriefingSelection([after],before).event.id).toBe('new');
    expect(resolveBriefingSelection([after,other],before).state).toBe('ambiguous');
    expect(resolveBriefingSelection([],before).state).toBe('absent');
  });
  it('observed editions retain record-ledger consistency and filter without mutation',()=>{
    expect(snapshots.length).toBe(3);
    for(const snapshot of snapshots){
      const members=snapshot.stories.slice(0,15);
      const result=makeResult(members);
      const events=buildEventBriefings(result);
      const signature=insightEvidenceRevisionSignature(result);
      expect(filterBriefings(events,'','','','coverage')).toHaveLength(1);
      expect(insightEvidenceRevisionSignature(result)).toBe(signature);
      expect(events[0].reports.length).toBe(new Set(members.map(r=>r.id)).size);
    }
  });
  it('recognizes the independently selected filing progression or rejects later gold paraphrase in the real host corpus',()=>{
    // The named witness must survive normal live archive rotation.
    const frozen=['08','09','10','11'].flatMap(day=>JSON.parse(fs.readFileSync('benchmarks/insight/frozen-20261208-11/insight_2026-12-'+day+'.json','utf8')).stories);
    const byId=new Map(frozen.map(row=>[row.id,row]));
    const filing=['5e7ba8c9aa31c2d5','9efe2c4593d40265'].map(id=>byId.get(id));
    const gold=['11bd38c667c5d6c8','ad95fffd09f376c4'].map(id=>byId.get(id));
    expect(filing.every(Boolean)||gold.every(Boolean)).toBe(true);
    if(filing.every(Boolean)){
      const [event]=buildEventBriefings(makeResult(filing));
      expect(event.development?.before.source.id).toBe(filing[0].id);
      expect(event.development?.after.source.id).toBe(filing[1].id);
    }
    if(gold.every(Boolean)){
      const [event]=buildEventBriefings(makeResult(gold));
      expect(event.development).toBeNull();
      expect(event.correction).toBeNull();
    }
  });
  it('revision signature includes source evidence even when parent ID and headline remain the same',()=>{
    const result=makeResult(sample);
    const before=insightEvidenceRevisionSignature(result);
    const row=sample[0];
    // Controlled revision falsifier derived from an actual second source record,
    // not a fabricated article or production acceptance substitute.
    result.storiesById.set(row.id,{...row,summary:sample.find(s=>s.summary && s.summary!==row.summary)?.summary||sample[1].title});
    expect(insightEvidenceRevisionSignature(result)).not.toBe(before);
  });
});

it('retains explicit publisher-reported changes as a separate source-grounded lane',()=>{
 const reports=pool.map(row=>({...row,excerpt:row.summary||'',hidden:false}));
 const changes=extractReportedChanges(reports);
 expect(changes.length).toBeGreaterThan(0);
 for(const change of changes){
  expect(change.source.title).toContain(change.excerpt);
  expect(change.source.url).toBeTruthy();
  expect(change.source.publishedAt).toBeGreaterThan(0);
  expect(change.actor.length).toBeGreaterThan(0);
  expect(change.object.length).toBeGreaterThan(0);
 }
});

it('keeps real intransitive accidents and prospective restoration projects out of the explicit-change lane',()=>{
 const contrast=pool.filter(row=>/school van with 17 children overturns|tons of stone to help restore/i.test(row.title));
 for(const row of contrast)expect(readExplicitChangeContributions(row)).toHaveLength(0);
 // Shared host corpora can have different dates; actual source controls are
 // exercised whenever present. The complete NW archived replay is recorded.
 const reported=pool.filter(row=>/IRCTC rolls back mandatory Vande Bharat meal charges|court overturns ruling|appeals court overturns|FDA suspends licences|restores digital banking services|revises building rules|BCB cancels/i.test(row.title));
 for(const row of reported)expect(readExplicitChangeContributions(row).length).toBeGreaterThan(0);
});

it('reads a change that a headline states after a comma, with its own actor',()=>{
 // Times of India, in the edition of 31 December 2026. The live check above
 // failed on it, because only the statement before the comma was read.
 const title='Texas man discovers $500,000 judgment after moving to Nebraska, appeals court overturns ruling';
 expect(readExplicitChangeContributions({title})).toEqual([{kind:'Reported reversal',actor:['appeals','court'],object:['ruling'],action:'overturns',scope:'appeals court overturns ruling',span:title}]);
 const [change]=extractReportedChanges([{id:'c0a94be0e2e1d31a',title,url:'https://example.org/a',publishedAt:1}]);
 expect(change.excerpt).toBe('appeals court overturns ruling');
 // A list, an aside, a missing actor, a condition, a denial and a plan stay out.
 for(const held of [
  'Burger King, Zepto, Blinkit suspends deliveries',
  'Governor, a former judge, overturns ruling',
  'Texas man discovers judgment, overturns ruling',
  'Texas man discovers judgment, appeals court may overturn ruling',
  'Texas man discovers judgment, appeals court overturns ruling if papers are missing',
  'Texas man denies judgment, appeals court overturns ruling',
  'Texas man discovers judgment, ruling overturned',
 ])expect(readExplicitChangeContributions({title:held}),held).toEqual([]);
});
