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

test('Chennai schedule excludes a different date in the same publisher article',()=>{
 const [row]=occurrences({title:'Chennai Power Cut On December 5: Scheduled Maintenance',
  body:'Maintenance on Saturday December 5 will suspend electricity from 9 am to 2 pm.\nMeanwhile, Korattur lost power on Friday December 4 from 10 am to 3 pm.',
  url:'https://example.org/chennai-maintenance',publishedAt:now},chennai,now);
 assert.deepEqual(row.impactWindows.map(w=>[w.startAt,w.endAt]),[[Date.parse('2026-12-05T03:30Z'),Date.parse('2026-12-05T08:30Z')]]);
});
test('explicit separately dated clauses keep their individual clocks',()=>{
 const [row]=occurrences({title:'Chennai power shutdown on December 5 and December 7',
  body:'On December 5, Anna Salai will be affected from 9 am to 2 pm.\nOn December 7, Porur will be affected from 11 am to 1 pm.',
  url:'https://example.org/chennai-separate-days',publishedAt:now},chennai,now);
 assert.deepEqual(row.impactWindows.map(w=>[w.startAt,w.endAt]),[
  [Date.parse('2026-12-05T03:30Z'),Date.parse('2026-12-05T08:30Z')],
  [Date.parse('2026-12-07T05:30Z'),Date.parse('2026-12-07T07:30Z')],
 ]);
});
test('same-day sparse refresh retains an exact window while explicit rescheduling can change the day',()=>{
 const source={title:'Road closure in Muscat December 5, 2026',url:'https://example.org/road-1',publishedAt:now};
 const old=occurrences({...source,body:'Qurum from 7 am to 10 am'},muscat,now);
 const sparse=occurrences(source,muscat,now+1000);
 assert.equal(merge(old,sparse,now+1000)[0].impactWindows[0].precision,'time');
 const changed=occurrences({...source,title:'Road closure in Muscat December 7, 2026',publishedAt:now+2000},muscat,now+2000);
 const [next]=merge(old,changed,now+2000);
 assert.equal(next.impactWindows[0].precision,'day');
 assert.equal(next.impactWindows[0].startAt,Date.parse('2026-12-06T20:00Z'));
});
test('one utility bulletin repeating a time range does not invent multiple windows',()=>{
 const [row]=occurrences({title:'சென்னையில் (05.12.2026) மின்தடை',
  body:'காலை 9 மணி முதல் பிற்பகல் 2 மணி வரை மின் தடை.\nஅண்ணாசாலை காலை 9 மணி முதல் பிற்பகல் 2 மணி வரை மின் தடை.',
  url:'https://example.org/tamil-disruption',publishedAt:now},chennai,now);
 assert.deepEqual(row.impactWindows.map(w=>[w.startAt,w.endAt]),[[Date.parse('2026-12-05T03:30Z'),Date.parse('2026-12-05T08:30Z')]]);
 assert.ok(row.impactWindows[0].areas.includes('அண்ணாசாலை'));
});
test('a provider retention timestamp cannot keep an ended exact restriction active',()=>{
 const base={title:'Traffic closure in Muscat December 5',url:'https://example.org/closure',publishedAt:now,body:'7 am to 10 am',expiryAt:Date.parse('2026-12-06T23:30Z')};
 const end=Date.parse('2026-12-05T06:00Z');
 assert.equal(occurrences(base,muscat,end-1)[0].expiresAt,end);
 assert.deepEqual(occurrences(base,muscat,end),[]);
});
