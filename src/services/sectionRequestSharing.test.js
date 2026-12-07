import {expect,it,vi} from 'vitest';
import {shareSectionRequest} from './sectionRequestSharing.js';
it('joins real in-flight results without requiring a persisted cache and keeps metadata',async()=>{
 const flights=new Map();let release;
 const acquire=vi.fn(()=>new Promise(resolve=>release=resolve));
 const first=shareSectionRequest(flights,'same',acquire);
 const second=shareSectionRequest(flights,'same',acquire);
 await Promise.resolve();
 const rows=Object.assign([{id:'report'}],{staleReason:'snapshot-age',fetchDiagnostics:{section:'world'}});
 release(rows);
 expect(await first).toEqual(rows);const joined=await second;
 expect(joined).toEqual(rows);expect(joined).not.toBe(rows);
 expect(acquire).toHaveBeenCalledTimes(1);expect(flights.size).toBe(0);
});
it('separates incompatible requests and releases failed ownership',async()=>{
 const flights=new Map(),a=shareSectionRequest(flights,'source-a',()=>Promise.reject(Error('failed'))),
 b=shareSectionRequest(flights,'source-b',()=>[{id:'b'}]);
 await expect(a).rejects.toThrow('failed');expect(await b).toEqual([{id:'b'}]);expect(flights.size).toBe(0);
 expect(await shareSectionRequest(flights,'source-a',()=>[{id:'new'}])).toEqual([{id:'new'}]);
});
