import fs from 'node:fs';
import {describe,it,expect} from 'vitest';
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
