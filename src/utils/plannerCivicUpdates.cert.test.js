// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import plannerStorage from './plannerStorage.js';
import { civicPlannerItem, normalizeSnapshot } from '../features/civic/civicService.js';
import { civicUpdateRecords, findCivicPlanUpdate, savedCivicCities, sameCivicPlanOccurrence } from '../features/civic/civicPlannerLinks.js';
import { buildExplicitPlannerSave } from './plannerIntelligenceBridge.js';

vi.mock('../runtime/runtimeCapabilities.js',()=>({getRuntimeCapabilities:()=>({isStaticHost:true})}));
const DAY=86400000,now=Date.parse('2026-12-05T05:00Z');
const muscat={id:'muscat',name:'Muscat',timezone:'Asia/Muscat'};
const start=Date.parse('2026-12-05T08:00Z');
const make=(id,extra={})=>({
 id,cityId:'muscat',city:'Muscat',timezone:muscat.timezone,kind:'road',
 title:'Same route and publisher for recurring notices',url:'https://example.org/schedule',
 source:'Traffic desk',status:'notice',publishedAt:now-DAY,expiresAt:start+3600000,
 impactWindows:[{startAt:start,endAt:start+3600000,precision:'time'}],...extra,
});
const old=make('civic-original');
const later=make('civic-amendment',{lineageIds:['civic-original'],updatedAt:now,updateKind:'revised',
 impactWindows:[{startAt:start+DAY,endAt:start+DAY+3600000,precision:'time'}]});
const close=make('civic-amendment',{lineageIds:['civic-original'],status:'resolved',updatedAt:now+1000});
beforeEach(()=>{localStorage.clear();vi.spyOn(plannerStorage,'savePlanToApi').mockResolvedValue(true);});
afterEach(()=>{localStorage.clear();vi.restoreAllMocks();});

describe('Planner Civic notice links',()=>{
 it('uses the actual save adapter and rejects a duplicate on a moved date without any storage or sync write',()=>{
  const first=buildExplicitPlannerSave(civicPlannerItem(old),'2026-12-05',now);
  expect(first.planDate).toBe('2026-12-05');
  expect(plannerStorage.addItem(first.planDate,{...first,note:'School pickup first',reminder:{minutes:40}}).ok).toBe(true);
  const bytes=localStorage.getItem('upAhead_planner');
  const replacement=buildExplicitPlannerSave(civicPlannerItem(later),'2026-12-06',now);
  expect(replacement.planDate).toBe('2026-12-06');
  expect(plannerStorage.addItem(replacement.planDate,replacement)).toMatchObject({ok:false,reason:'duplicate'});
  expect(localStorage.getItem('upAhead_planner')).toBe(bytes);
  expect(plannerStorage.savePlanToApi).toHaveBeenCalledTimes(1);
  const saved=plannerStorage.getPlan()[first.planDate][0];
  expect(saved).toMatchObject({note:'School pickup first',reminder:{minutes:40},eventStartAt:start});
  expect(savedCivicCities(plannerStorage.getPlan())).toEqual(['muscat']);
  expect(findCivicPlanUpdate(saved,civicUpdateRecords([], [later],muscat,now))).toMatchObject({updateKind:'revised'});
  expect(findCivicPlanUpdate(saved,civicUpdateRecords([], [close],muscat,now+1000))).toMatchObject({updateKind:'resolved',impactWindows:[]});
 });
 it('keeps two different published civic occurrences separate regardless of identical article URL and title',()=>{
  const a=civicPlannerItem(old);
  const b=civicPlannerItem(make('civic-next-day',{impactWindows:[{startAt:start+DAY,endAt:start+DAY+3600000,precision:'time'}]}));
  expect(sameCivicPlanOccurrence(a,b)).toBe(false);
  expect(plannerStorage.addItem('2026-12-05',a).ok).toBe(true);
  expect(plannerStorage.addItem('2026-12-06',b).ok).toBe(true);
  expect(sameCivicPlanOccurrence(a,{...a,cityId:'chennai'})).toBe(false);
  expect(sameCivicPlanOccurrence(a,{...a,type:'event',isOffer:true})).toBe(false);
 });
 it('preserves the exact original user record during remove/undo restore',()=>{
  const a=civicPlannerItem(old);
  expect(plannerStorage.addItem('2026-12-05',{...a,note:'Allow another hour'}).ok).toBe(true);
  const [original]=plannerStorage.getPlan()['2026-12-05'];
  expect(plannerStorage.removeItem('2026-12-05',original.savedPlanId).ok).toBe(true);
  expect(plannerStorage.addItem('2026-12-05',original).ok).toBe(true);
  expect(plannerStorage.getPlan()['2026-12-05'][0]).toMatchObject({savedPlanId:original.savedPlanId,note:original.note,eventStartAt:start});
 });
 it('retains the published cancellation after it disappears from active cards, bounded to seven days',()=>{
  const phase1=civicUpdateRecords([], [close],muscat,now+1000);
  const phase2=civicUpdateRecords(phase1,[],muscat,now+3*DAY);
  expect(phase2).toEqual(phase1);
  const normalized=normalizeSnapshot({schemaVersion:1,cityId:'muscat',items:[],plannerUpdates:phase2,fetchedAt:now+3*DAY},muscat);
  expect(findCivicPlanUpdate(civicPlannerItem(old),normalized.plannerUpdates)?.updateKind).toBe('resolved');
  expect(civicUpdateRecords(phase2,[],muscat,now+8*DAY)).toEqual([]);
 });
 it('does not guess from missing sources, old reports, another city, malicious links or ambiguous lineage',()=>{
  const a=civicPlannerItem(old);
  const updates=civicUpdateRecords([], [later,{...later,id:'civic-ambiguous'}],muscat,now);
  expect(findCivicPlanUpdate(a,[])).toBeNull();
  expect(findCivicPlanUpdate(a,updates)).toBeNull();
  expect(findCivicPlanUpdate({...a,cityId:'chennai'},updates)).toBeNull();
  expect(findCivicPlanUpdate({...a,updatedAt:now},updates.slice(0,1))).toBeNull();
  expect(civicUpdateRecords([], [{...later,url:'javascript:alert(1)'}],muscat,now)).toEqual([]);
 });
});
