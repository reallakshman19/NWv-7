import {describe,it,expect} from 'vitest';
import fs from 'node:fs';
import {recoverSectionEdition} from './sectionEditionRecovery.js';
import {selectPrefetchedSectionItems} from '../adapters/sectionsSnapshotFetcher.js';
// Actual archived publication bytes; deliberately isolate one successful lane
// from a second real publication to exercise partial delivery, not a mock API.
const original=JSON.parse(fs.readFileSync('public/newsdata/sections_latest.json','utf8'));
const at=Number(original.fetchedAt);
const priorAt=at-3600000;
const prior={...original,fetchedAt:priorAt,runtimeDataSource:{effective:'github_static'},sectionPublication:Object.fromEntries(Object.keys(original.sections).map(k=>[k,{status:'fresh',fetchedAt:priorAt}]))};
const live={...original,sections:{world:original.sections.world},sectionPublication:{world:{status:'fresh',fetchedAt:at}},runtimeDataSource:{effective:'stateless_live'},provisional:true};
describe('partial recovery preserves producer epoch and lane coverage',()=>{
 it('recovers real World reports while retaining every other lane',()=>{
  const mixed=recoverSectionEdition(prior,live,at);
  expect(mixed.recoveredLanes).toEqual(['world']);expect(Object.keys(mixed.sections)).toEqual(Object.keys(prior.sections));expect(mixed.sections.india).toBe(prior.sections.india);
  expect(mixed.sectionPublication.india.fetchedAt).toBe(priorAt);expect(mixed.sectionPublication.world.fetchedAt).toBe(at);
 });
 it('never stamps failed or backfilled lanes as recovered',()=>expect(recoverSectionEdition(prior,{...live,sectionPublication:{world:{status:'unavailable',fetchedAt:at}}},at)).toBe(prior));
 it('keeps exact constituent epochs instead of inventing a composite hash',()=>{
  const mixed=recoverSectionEdition(prior,live,at);
  expect(mixed.contentHash).toBe('');expect(mixed.sectionOrigins.world.effective).toBe('stateless_live');expect(mixed.sectionOrigins.india.effective).toBe('github_static');
  expect(selectPrefetchedSectionItems(mixed,'world',5,at).summary.fetchedAt).toBe(at);
  expect(selectPrefetchedSectionItems(mixed,'india',5,at).summary.fetchedAt).toBe(priorAt);
 });
 it('does not regress a lane when an older edition arrives',()=>expect(recoverSectionEdition(live,{...prior,sections:{world:prior.sections.world}},at)).toBe(live));
 it('rejects a future lane clock',()=>expect(recoverSectionEdition(prior,{...live,sectionPublication:{world:{status:'fresh',fetchedAt:at+3600000}}},at)).toBe(prior));
});
