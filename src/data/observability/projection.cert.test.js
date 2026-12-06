import {describe,it,expect} from 'vitest';
import {applyReceipt,getProjection} from './projection.js';
import {normalizeReceipt} from './contracts.js';
const e=(n,operation,outcome,usable)=>normalizeReceipt({moduleId:'sections',operation,stage:'acquisition',spanId:'s'+n,usable,outcome,producerTimestamp:1000},{eventId:'e'+n,sessionId:'s',sequence:n,observedAt:1000+n});
describe('operation-owned health projection',()=>{
it('cache and joined reads do not clear acquisition faults',()=>{const s=new Map();applyReceipt(s,e(1,'dataset-load','failed',false));applyReceipt(s,e(2,'cache-read','success',true));expect(getProjection(s,2000).modules.sections.severity).toBe('critical');});
it('a different successful operation cannot hide a producer failure',()=>{const s=new Map();applyReceipt(s,e(1,'dataset-load','failed',false));applyReceipt(s,e(2,'render','success',true));expect(getProjection(s,2000).modules.sections.severity).toBe('critical');});
it('only the matching operation recovers',()=>{const s=new Map();applyReceipt(s,e(1,'dataset-load','failed',false));applyReceipt(s,e(2,'dataset-load','success',true));expect(getProjection(s,2000).modules.sections.severity).toBe('healthy');});
});
