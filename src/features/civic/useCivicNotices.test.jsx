// @vitest-environment jsdom
import {act,renderHook,waitFor} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {useCivicNotices} from './useCivicNotices.js';

const deferred=()=>{
 let resolve;
 const promise=new Promise(f=>{resolve=f;});
 return {promise,resolve};
};
const snapshot=id=>({items:[{id,priority:1,expiresAt:Date.now()+3600000}]});
const response=id=>({snapshot:snapshot(id),error:null});
it('shows two cities independently and discards a deselected city’s late response',async()=>{
 const first=deferred(),second=deferred();
 const loader={cached:vi.fn(()=>null),load:vi.fn(c=>c.id==='chennai'?first.promise:second.promise)};
 const {result,rerender}=renderHook(({locations})=>useCivicNotices({locations},loader),{initialProps:{locations:['Chennai','Muscat']}});
 expect(result.current.loading).toBe(true);
 await act(async()=>second.resolve(response('muscat')));
 await waitFor(()=>expect(result.current.items.map(x=>x.id)).toEqual(['muscat']));
 expect(result.current.loading).toBe(true);
 rerender({locations:['Muscat']});
 await waitFor(()=>expect(result.current.loading).toBe(false));
 await act(async()=>first.resolve({snapshot:null,error:'Chennai unavailable'}));
 expect(result.current.items.map(x=>x.id)).toEqual(['muscat']);
 expect(result.current.errors).toEqual([]);
});
