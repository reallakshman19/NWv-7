import {describe,it,expect} from 'vitest';
import {createWorkerMeasurements} from './workerMeasurements.js';
describe('opt-in worker timings',()=>{
 it('does no measurement until explicitly enabled; distinguishes sync and async duration',()=>{let now=0;const m=createWorkerMeasurements(()=>now);expect(m.time()).toBeNull();m.start();let t=m.time();now+=5;m.record('ingest',t,10,{pending:10});t=m.time();now+=20;m.record('persist',t,10,{ok:true,age:90});expect(m.stop()).toMatchObject({receipts:10,persisted:10,ingestMs:5,persistMs:20,maxQueueAgeMs:90});expect(m.read()).toBeNull();});
});
