import {describe,it,expect} from 'vitest';
import {createJournalSession,expiredSession,mayRetireSession,splitSessionRuns} from './sessionRetention.js';
const DAY=86400000,hash='a'.repeat(64);
describe('journal session lifetime',()=>{
 it('rotates daily but not backward on clock correction',()=>{let now=100*DAY;const id=createJournalSession(()=>now,p=>p+'-test');const first=id();now+=DAY;const second=id();expect(second).not.toBe(first);now-=DAY*2;expect(id()).toBe(second);});
 it('never retires legacy or partially retained session heads',()=>{const head={sessionId:'session-day-1-test',ordinal:2,hash},prefix={schemaVersion:1,sessionId:head.sessionId,firstOrdinal:1,lastOrdinal:2,lastHash:hash,prunedCount:2,lastPrunedAt:5*DAY};expect(mayRetireSession(head,prefix,100*DAY)).toBe(true);expect(mayRetireSession(head,{...prefix,lastOrdinal:1},100*DAY)).toBe(false);expect(expiredSession('session-old',100*DAY)).toBe(false);});
 it('preserves ingress order across session rollover',()=>expect(splitSessionRuns([{sessionId:'a'},{sessionId:'a'},{sessionId:'b'},{sessionId:'a'}]).map(g=>g.length)).toEqual([2,1,1]));
});
