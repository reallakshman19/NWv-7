import {it,expect} from 'vitest';
import {DEFAULT_CONFIG} from '../types';
import type {InsightStory} from '../types';
import {setCachedSlot,mergeSlotStories,getCachedSlot,cacheStatus} from './cacheManager';
import {runInsightPipeline} from '../pipeline/pipeline';
it('complete snapshot cache never consumes or replaces another authority slot',async()=>{
 const now=Date.now(),row={id:'old-authority',publishedAt:now-5*3600000} as InsightStory;
 setCachedSlot('minus4h',[row],DEFAULT_CONFIG);
 const local=new Map();
 expect(mergeSlotStories({},DEFAULT_CONFIG,local,now)).toEqual([]);
 expect(cacheStatus(DEFAULT_CONFIG,local,now).minus4h.hit).toBe(false);
 const result=await runInsightPipeline(async()=>[],DEFAULT_CONFIG,undefined,undefined,undefined,{referenceMs:now});
 expect(result.storiesById.size).toBe(0);
 expect(result.slotsRefetched).toHaveLength(6);
 expect(result.ranAt).toBe(now);
 expect(getCachedSlot('minus4h',DEFAULT_CONFIG)?.stories[0]?.id).toBe('old-authority');
});
