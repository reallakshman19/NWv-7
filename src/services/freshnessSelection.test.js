import {describe,it,expect} from 'vitest';
import {corePublicationClock,needsLivePublication,selectNewerPublication,overdueSectionTargets} from './freshnessSelection.js';
import {validateFreshnessPreference} from '../utils/freshnessPreferences.js';
const now=Date.UTC(2026,11,13,12), min=60000;
// Deterministic decision-level counterexamples, not provider simulations.
function edition(at,worldAt=at,status='fresh'){
 return {fetchedAt:at,sections:{topStories:[1],world:[1]},sectionPublication:{topStories:{fetchedAt:at,status:'fresh'},world:{fetchedAt:worldAt,status}}};
}
describe('freshness decision and monotonic publication',()=>{
 it('detects seven-hour scheduler gap',()=>expect(needsLivePublication(edition(now-420*min),{mode:'hybrid',minutes:15},now)).toBe(true));
 it('does not fetch live on current publication',()=>expect(needsLivePublication(edition(now-min),{mode:'hybrid',minutes:15},now)).toBe(false));
 it('does not let new envelope hide old core lane',()=>expect(needsLivePublication(edition(now,now-420*min),{mode:'hybrid',minutes:15},now)).toBe(true));
 it('a stale regional lane triggers recovery even with fresh core lanes',()=>{const a=edition(now-min);a.sections.india=[1];a.sectionPublication.india={status:'retained',fetchedAt:now-420*min};expect(needsLivePublication(a,{mode:'hybrid',minutes:15},now)).toBe(true);});
 it('targets only the overdue lane and avoids all live work for fresh publications',()=>{
   expect(overdueSectionTargets(edition(now-min,now-420*min),{mode:'hybrid',minutes:15},now)).toEqual(['world']);
   expect(overdueSectionTargets(edition(now-min),{mode:'hybrid',minutes:15},now)).toEqual([]);
   expect(overdueSectionTargets(null,{mode:'hybrid',minutes:15},now)).toBeNull();
 });
 it('retained lane triggers recovery',()=>expect(corePublicationClock(edition(now,now,'retained'))).toBe(0));
 it('keeps good primary during relay failure',()=>{const a=edition(now-min);expect(selectNewerPublication(a,null)).toBe(a);});
 it('rejects out-of-order older result',()=>{const a=edition(now-min);expect(selectNewerPublication(a,edition(now-2*min))).toBe(a);});
 it('adopts fresher compatible whole edition',()=>{const b=edition(now);expect(selectNewerPublication(edition(now-min),b)).toBe(b);});
 it('never replaces a complete primary with a partial live edition',()=>{
   const a=edition(now-min);a.sections.india=[1];
   expect(selectNewerPublication(a,edition(now))).toBe(a);
 });
 it('requires explicit interval for hybrid',()=>expect(()=>validateFreshnessPreference({mode:'hybrid',minutes:null})).toThrow());
 it('rejects credentials and non-HTTPS relay',()=>expect(()=>validateFreshnessPreference({mode:'live',relay:'http://user:secret@example.com'})).toThrow());
});
