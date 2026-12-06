import {describe,it,expect,vi} from 'vitest';
import {createCaptureBoundary} from './captureBoundary.js';
import {createDispatch} from './dispatch.js';
describe('capture continuity boundary',()=>{
 it('excludes pre-pause receipts for only affected module and preserves global cutoff',()=>{const c=createCaptureBoundary();c.reset({moduleId:'weather',cutoff:10,revision:1});expect(c.accepts({moduleId:'weather',sequence:9})).toBe(false);expect(c.accepts({moduleId:'main',sequence:9})).toBe(true);c.reset({cutoff:20,revision:2});expect(c.accepts({moduleId:'main',sequence:19})).toBe(false);c.reset({moduleId:'weather',cutoff:25,revision:3});expect(c.accepts({moduleId:'weather',sequence:24})).toBe(false);expect(c.accepts({moduleId:'main',sequence:24})).toBe(true);expect(c.reset({cutoff:0,revision:2})).toBe(false);});
 it('replays capture reset to newly created worker before old queued events',()=>{const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w});d.submit({sequence:1});d.resetProjection({moduleId:null,cutoff:1,revision:1});expect(w.postMessage).not.toHaveBeenCalled();d.flush();expect(w.postMessage.mock.calls[0][0]).toMatchObject({type:'capture-reset',reset:{cutoff:1,revision:1}});expect(w.postMessage.mock.calls[1][0]).toMatchObject({type:'append',events:[{sequence:1}]});d.close();});
});
