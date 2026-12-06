import {describe,it,expect} from 'vitest';
import {createCivicDecisionAudit} from './decisionAudit.mjs';
import {occurrences} from './core.mjs';
describe('Civic decision evidence',()=>{
it('records actual rejection branches without changing output',()=>{const city={id:'muscat',name:'Muscat',aliases:['Muscat'],corridors:[],timezone:'Asia/Muscat'};const reasons=[];expect(occurrences({title:'Road closure',url:'https://example.com/news'},city,Date.now(),[],r=>reasons.push(r))).toEqual([]);expect(reasons).toEqual(['outside_city_scope']);});
it('bounds public digest rows and counts omitted detail',()=>{const a=createCivicDecisionAudit(1);a.add('join',{title:'public notice',url:'https://example.com'},'RECOGNIZED','document_accepted');a.add('join',{title:'next'},'REJECTED','missing_title_or_url');expect(a.snapshot()).toMatchObject({total:2,captured:1});expect(a.snapshot().rows[0].recordDigest).toMatch(/^[a-f0-9]{64}$/);expect(a.snapshot().rows[0]).not.toHaveProperty('url');});
});
