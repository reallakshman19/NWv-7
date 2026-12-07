import {describe,it,expect} from 'vitest';
import {createAutoPublication} from './autoPublication.js';
describe('authorized idle publication scheduling',()=>{
 it('does not schedule without consent, pending work and available resources; backs off on failure',async()=>{
 let now=0,allowed=false,work=2,attempts=0,next=0;const timers=new Map();
 const auto=createAutoPublication({clock:()=>now,canRun:()=>allowed,pending:()=>work>0,schedule:(fn,ms)=>{timers.set(++next,{fn,ms});return next;},cancel:id=>timers.delete(id),publish:async()=>{attempts++;if(attempts===1)throw Error('GITHUB_UNAVAILABLE');work--;}});
 const tick=async()=>{const [id,t]=[...timers][0];timers.delete(id);now+=t.ms;t.fn();await Promise.resolve();await Promise.resolve();};
 auto.wake();expect(timers.size).toBe(0);auto.setEnabled(true);expect(timers.size).toBe(0);allowed=true;auto.workloadChanged();expect(timers.size).toBe(1);await tick();expect(attempts).toBe(1);expect(auto.state().autoError).toBe('GITHUB_UNAVAILABLE');expect([...timers.values()][0].ms).toBeGreaterThan(0);
 allowed=false;auto.workloadChanged();expect(timers.size).toBe(0);allowed=true;auto.workloadChanged();await tick();expect(work).toBe(1);expect(auto.state().autoError).toBe(null);auto.setEnabled(false);expect(timers.size).toBe(0);expect(auto.state().autoEnabled).toBe(false);
 });
});

it('treats preemption as a normal idle deferral rather than a failed remote publication',async()=>{let allowed=true,now=0,fn;const auto=createAutoPublication({clock:()=>now,canRun:()=>allowed,pending:()=>true,schedule:(cb)=>{fn=cb;return 1;},cancel:()=>{},publish:signal=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('HISTORY_CANCELLED')),{once:true}))});auto.setEnabled(true);fn();allowed=false;auto.workloadChanged();await Promise.resolve();await Promise.resolve();expect(auto.state().autoError).toBe(null);expect(auto.state().autoRunning).toBe(false);now=1001;auto.setEnabled(false);});
