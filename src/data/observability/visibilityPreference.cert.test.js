import {describe,it,expect} from 'vitest';
import {createHealthVisibility,HEALTH_VISIBILITY_KEY} from './visibilityPreference.js';
describe('developer health visibility',()=>{
 it('persists presentation choice independently of capture level',()=>{
  const data=new Map();const storage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  const preference=createHealthVisibility(()=>storage);let notifications=0;
  preference.subscribe(()=>notifications++);
  expect(preference.get()).toBe(true);preference.set(false);preference.set(false);
  expect(notifications).toBe(1);expect(data.get(HEALTH_VISIBILITY_KEY)).toBe('off');
  expect(createHealthVisibility(()=>storage).get()).toBe(false);
 });
 it('remains usable when storage is unavailable',()=>{
  const preference=createHealthVisibility(()=>{throw Error('unavailable');});
  preference.set(false);expect(preference.get()).toBe(false);
 });
});
