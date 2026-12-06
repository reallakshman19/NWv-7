import {describe,it,expect,vi} from 'vitest';
import {createSlotProjectionCache} from './insightSnapshotIntake.js';
describe('Insight slot projection reuse',()=>{
 it('reuses one projection across concurrent slot reads and expires at exact publication boundaries',()=>{
  const now=1700000000000,H=3600000,rows=[{publishedAt:now-4*H+100},{publishedAt:now+200}];
  const build=vi.fn(t=>({t}));
  const project=createSlotProjectionCache(build,()=>rows);
  const first=project(now);
  expect(project(now+99)).toBe(first);
  expect(build).toHaveBeenCalledTimes(1);
  expect(project(now+100)).not.toBe(first);
  expect(project(now+199).t).toBe(now+100);
  expect(project(now+200).t).toBe(now+200);
  expect(build).toHaveBeenCalledTimes(3);
  expect(project(now-10).t).toBe(now-10);
 });
});
