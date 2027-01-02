import {describe,it,expect} from 'vitest';
import {createHealthVisibility,HEALTH_VISIBILITY_KEY,isLocalPreview} from './visibilityPreference.js';
const store=()=>{const data=new Map();return {data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};};
describe('maintenance controls preference',()=>{
 it('hides them on the live app and shows them in a local preview until someone chooses',()=>{
  expect(createHealthVisibility(store,false).get()).toBe(false);
  expect(createHealthVisibility(store,true).get()).toBe(true);
 });
 it('tells a server on this computer or home network from a public address',()=>{
  for(const host of ['localhost','app.localhost','127.0.0.1','[::1]','192.168.1.20','10.0.0.5','172.20.1.1'])expect(isLocalPreview(host),host).toBe(true);
  for(const host of ['jannal.netlify.app','reallakshman19.github.io','127.0.0.1.example.com','localhost.example.com','172.32.1.1','192.168.1.20.nip.io','',undefined])expect(isLocalPreview(host??''),String(host)).toBe(false);
 });
 it('keeps the choice made in Settings in both places',()=>{
  const storage=store();const live=createHealthVisibility(()=>storage,false);let notifications=0;
  live.subscribe(()=>notifications++);live.set(true);live.set(true);
  expect(notifications).toBe(1);expect(storage.data.get(HEALTH_VISIBILITY_KEY)).toBe('on');
  expect(createHealthVisibility(()=>storage,false).get()).toBe(true);
  createHealthVisibility(()=>storage,true).set(false);
  expect(createHealthVisibility(()=>storage,true).get()).toBe(false);
 });
 it('remains usable when storage is unavailable',()=>{
  const preference=createHealthVisibility(()=>{throw Error('unavailable');},true);
  preference.set(false);expect(preference.get()).toBe(false);
 });
});
