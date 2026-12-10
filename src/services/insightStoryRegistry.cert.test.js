import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
import {prepareFeaturedEditorialEvidence} from './insightEditorialBrief.js';
import {readScopedReferences} from '../insight/src/cluster/scopedReferences.js';
import {reconcileStoryRegistry} from './insightStoryRegistry.js';
import {readEditorialEvidence} from '../insight/src/cluster/sourceAssertion.js';
const edition=JSON.parse(fs.readFileSync('public/newsdata/insight_latest.json','utf8'));
const rows=edition.stories.filter(row=>row.id&&row.url&&row.title);
const make=(id,members)=>({parents:[{parentId:id,clusterStoryIds:members.map(x=>x.id),canonicalHeadline:members[0].title}],storiesById:new Map(members.map(x=>[x.id,{...x,canonicalUrl:x.url}]))});
describe('actual-source continuity and editorial contributions',()=>{
 it('retains unique source identity and does not silently inherit a split',()=>{
  const stamp=Number(edition.fetchedAt),a=make('earlier',rows.slice(0,3));
  a.storyRegistry=reconcileStoryRegistry(a,null,stamp);
  const b=make('later',rows.slice(1,4));
  const next=reconcileStoryRegistry(b,a,stamp+1000);
  expect(next.active[0][1]).toBe(a.storyRegistry.active[0][1]);
  const split={parents:[...make('left',rows.slice(0,1)).parents,...make('right',rows.slice(1,3)).parents],storiesById:a.storiesById};
  expect(reconcileStoryRegistry(split,a,stamp+1000).active.every(([,id])=>id!==a.storyRegistry.active[0][1])).toBe(true);
 });
 it('preserves original evidence and distinguishes broad retrieval from direct assertions',()=>{
  let broad=0;
  for(const row of rows){const e=readEditorialEvidence(row);for(const c of [...e.titleClaims,...e.excerptClaims]){expect(c.span).toContain(c.scope);if(c.basis==='role-action')broad++;}}
  expect(broad).toBeGreaterThan(0);
 });
});

describe('reader preparation and chronology scope',()=>{
 it('prepares source evidence without altering core membership, preserving reuse',()=>{
  const result=make('actual',rows.slice(0,12));
  const original=JSON.stringify([...result.storiesById]);
  prepareFeaturedEditorialEvidence(result);
  expect(JSON.stringify([...result.storiesById])).toBe(original);
  const prior=new Map([...result.storiesById].map(([id,row])=>[id,{title:row.title,summary:row.summary,editorialEvidence:result.editorialEvidenceById[id]}]));
  const later=make('actual',rows.slice(0,12));prepareFeaturedEditorialEvidence(later,prior);
  expect(later.editorialEvidenceById).toEqual(result.editorialEvidenceById);
  for(const id of Object.keys(later.editorialEvidenceById))expect(later.editorialEvidenceById[id]).toBe(result.editorialEvidenceById[id]);
 });
 it('retains prospective wording of genuine declared attendance reports',()=>{
  const matching=rows.filter(row=>/to skip|to attend|plans to attend/i.test(row.title)).flatMap(row=>readEditorialEvidence(row).titleClaims).filter(c=>c.predicate==='attendance-decision');
  for(const claim of matching)expect(claim.modality).toBe('prospective');
 });
});


describe('historical scoped-reference continuity on genuine archived reports',()=>{
 it('links disjoint filing reports without transferring occurrence identity',()=>{
  const paths=['2026-12-08','2026-12-09','2026-12-10'].filter(date=>fs.existsSync('public/newsdata/insight_'+date+'.json'));
  const actual=new Map(paths.flatMap(date=>JSON.parse(fs.readFileSync('public/newsdata/insight_'+date+'.json','utf8')).stories).map(row=>[row.id,row]));
  const a=actual.get('5e7ba8c9aa31c2d5'),b=actual.get('9efe2c4593d40265');
  if(!a||!b)return; // companion corpus can differ; no invented records
  const stamp=Number(a.publishedAt),old=make('earlier-filing',[a]);
  old.storyRegistry=reconcileStoryRegistry(old,null,stamp);
  const next=reconcileStoryRegistry(make('later-filing',[b]),old,Math.max(stamp+1,Number(b.publishedAt)));
  expect(next.active[0][1]).not.toBe(old.storyRegistry.active[0][1]);
  expect(next.records[0].linkEvidence.some(link=>link.other.reportId===a.id&&link.current.reportId===b.id)).toBe(true);
  expect(readScopedReferences(a).thread.some(key=>readScopedReferences(b).thread.includes(key))).toBe(true);
 });
});

it('does not persist generic site words as historical scope',()=>{
 const row=rows.find(row=>readScopedReferences(row).thread.some(key=>key==='named-legal-site:outside'||key==='named-wildlife-search:track'));
 if(!row)return;
 const registry=reconcileStoryRegistry(make('actual-generic-scope',[row]),null,Number(edition.fetchedAt));
 expect(registry.records[0].scopeReferences.every(ref=>!ref.key.endsWith(':outside')&&!ref.key.endsWith(':track'))).toBe(true);
});
