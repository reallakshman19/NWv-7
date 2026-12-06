import {describe,it,expect,vi} from 'vitest';
import {createDispatch} from './dispatch.js';
describe('bounded dispatch',()=>{
 it('does not create a worker or persist synchronously on submit',()=>{const factory=vi.fn(()=>({postMessage:vi.fn(),terminate:vi.fn()}));const d=createDispatch({createWorker:factory});d.submit({sequence:1});expect(factory).not.toHaveBeenCalled();d.close();});
 it('retains one batch in flight and bounds backlog',()=>{const w={postMessage:vi.fn(),terminate:vi.fn()};const d=createDispatch({createWorker:()=>w,gapFactory:g=>({sequence:9999,gap:g})});for(let i=0;i<800;i++)d.submit({sequence:i});expect(d.status().queued).toBe(500);expect(d.status().dropped).toBe(300);d.flush();expect(w.postMessage).toHaveBeenCalledTimes(1);expect(d.status().inFlight).toBe(101);d.flush();expect(w.postMessage).toHaveBeenCalledTimes(1);w.onmessage({data:{type:'ack',batchId:1}});d.flush();expect(w.postMessage).toHaveBeenCalledTimes(2);d.close();});
 it('worker failure stays isolated',()=>{const d=createDispatch({createWorker:()=>{throw Error('unavailable');}});d.submit({sequence:1});expect(()=>d.flush()).not.toThrow();expect(d.status().failures).toBe(1);expect(d.status().queued).toBe(1);d.close();});
});
