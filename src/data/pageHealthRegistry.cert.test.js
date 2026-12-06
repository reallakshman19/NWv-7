import {describe,it,expect} from 'vitest';
import {check,severity,envelopeChecks,publish,retire,getSnapshot,summary,healthRoute} from './pageHealthRegistry.js';
describe('advisory health',()=>{
it('unknown and neutral are not passing',()=>{expect(severity([])).toBe('unknown');expect(severity([check('a','A','neutral')])).toBe('unknown');});
it('fault outranks good observations',()=>expect(severity([check('a','A','healthy'),check('b','B','fault')])).toBe('fault'));
it('primary snapshot is not fallback',()=>expect(envelopeChecks({source:'snapshot',fallbackUsed:true,data:{authority:{fallback:false}}}).find(c=>c.id==='delivery').status).toBe('neutral'));
it('actual live fallback stays degraded',()=>expect(envelopeChecks({source:'live',data:{summaries:[{fetchDiagnostics:{servedFrom:'live-fallback'}}]}}).find(c=>c.id==='delivery').status).toBe('degraded'));
it('missing clock is not fresh',()=>expect(envelopeChecks({ok:true,freshness:'fresh'}).find(c=>c.id==='freshness').status).toBe('unknown'));
it('retired observations are historical',()=>{publish('/','test',[check('a','A','healthy')]);expect(summary(getSnapshot()['/']).status).toBe('healthy');retire('/','test');expect(summary(getSnapshot()['/']).status).toBe('unknown');expect(summary(getSnapshot()['/'],false).historical).toBe(true);});
it('normalizes private route identifiers',()=>expect(healthRoute('/following/private')).toBe('/following/:topicId'));
});
