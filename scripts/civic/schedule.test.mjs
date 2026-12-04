import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {occurrences,merge,dates,impactWindows} from './core.mjs';
import {clockRanges} from './schedule.mjs';
const {cities}=JSON.parse(fs.readFileSync(new URL('../../src/config/civic/cities.json',import.meta.url)));
const muscat=cities.find(c=>c.id==='muscat'),chennai=cities.find(c=>c.id==='chennai');
const now=Date.parse('2026-12-04T15:00:00Z');
test('Arabic/Tamil dates and local 24h clocks',()=>{
 assert.deepEqual(dates('٥ ديسمبر ٢٠٢٦',now,muscat.timezone),['2026-12-05']);
 assert.deepEqual(dates('டிசம்பர் 5 2026',now,chennai.timezone),['2026-12-05']);
 assert.deepEqual(dates('05.12.2026',now,chennai.timezone),['2026-12-05']);
 assert.equal(clockRanges('07:00 to 18:00')[0].end,1080);
 assert.equal(impactWindows('Qurum 7 am to 10 am; Ruwi 11 am to 6 pm',['2026-12-05'],muscat.timezone,muscat.aliases).length,2);
});
test('structured bulletin rows sharing a page do not collapse',()=>{
 const base={title:'Chennai scheduled power shutdown',url:'https://tneb.tnebnet.org/cpro/today.html',scope:'city',structured:true,category:'civic',observedAt:now,eventStartAt:now+3600000,eventEndAt:now+7200000,expiryAt:now+7200000};
 const rows=[...occurrences({...base,occurrenceId:'area-one'},chennai,now),...occurrences({...base,occurrenceId:'area-two'},chennai,now)];
 assert.equal(merge([],rows,now).length,2);
 assert.equal(rows[0].impactWindows[0].endAt,base.eventEndAt);
});
test('source revisions replace old schedule when the notice identity is unchanged',()=>{
 const base={title:'Road closures in Muscat December 5, 2026',url:'https://example.org/notice',publishedAt:now};
 const before=occurrences({...base,body:'7 am to 6 pm'},muscat,now);
 const after=occurrences({...base,body:'8 am to 4 pm'},muscat,now+1000);
 const [row]=merge(before,after,now+1000);
 assert.equal(row.impactWindows[0].endAt,Date.parse('2026-12-05T12:00:00Z'));
});
