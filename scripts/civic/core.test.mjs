import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {classify,occurrences,merge,dates,midnight,impactWindows} from './core.mjs';
const {cities}=JSON.parse(fs.readFileSync(new URL('../../src/config/civic/cities.json',import.meta.url)));
const [muscat,chennai]=cities;
const now=Date.parse('2026-12-04T15:00:00Z');
const doc={title:'Traffic diversions announced for Ironman Championship in Muscat, South Al Batinah',url:'https://timesofoman.com/article/179889',publishedAt:'2026-12-03T10:18:00Z',source:'Times of Oman'};
test('actual missed headline and cross-city scope',()=>{assert.equal(occurrences(doc,muscat,now)[0].kind,'road');assert.equal(occurrences(doc,chennai,now).length,0);});
test('multilingual impact',()=>{assert.ok(classify('إغلاق الطرق في مسقط').includes('road'));assert.ok(classify('சென்னை மின்தடை').includes('power'));assert.deepEqual(classify('Ironman Championship in Muscat'),[]);});
test('local calendar and clock',()=>{assert.equal(dates('Saturday, December 5, 2026',now,muscat.timezone)[0],'2026-12-05');assert.equal(midnight('2026-12-05',muscat.timezone),Date.parse('2026-12-04T20:00:00Z'));assert.equal(midnight('2026-12-05',chennai.timezone),Date.parse('2026-12-04T18:30:00Z'));assert.equal(impactWindows('7 am to 6 pm',['2026-12-05'],muscat.timezone)[0].endAt,Date.parse('2026-12-05T14:00:00Z'));});
test('empty refresh preserves valid occurrence; expiry and duplicate URL',()=>{const rows=occurrences(doc,muscat,now);assert.equal(merge(rows,[],now).length,1);assert.equal(merge(rows,rows,now).length,1);assert.equal(merge(rows,[],rows[0].expiresAt).length,0);});

test('related event preserves an undated notice without inventing restriction times',()=>{
 const event={id:'event-1',title:'Experience Oman IRONMAN Oman',city:'Muscat',eventStartAt:Date.parse('2026-12-05T06:30:00Z'),eventEndAt:Date.parse('2026-12-05T23:50:00Z')};
 const row=occurrences(doc,muscat,now,[event])[0];
 assert.equal(row.relatedEventId,event.id);
 assert.deepEqual(row.impactWindows,[]);
 assert.equal(row.expiresAt,event.eventEndAt);
});
test('committed Local News snapshot replay at its original clock',()=>{
 const local=JSON.parse(fs.readFileSync(new URL('../../public/data/travel-local-muscat.json',import.meta.url)));
 const story=local.stories.find(x=>/traffic diversions.*ironman/i.test(x.title));
 if(story)assert.ok(occurrences(story,muscat,Date.parse(local.generatedAt)).some(r=>r.kind==='road'));
});

test('tracking parameters do not create a new civic occurrence, but linked notice IDs remain distinct',()=>{
 const original=occurrences({...doc,url:'https://example.org/details?id=one&utm_campaign=local'},muscat,now);
 const repeat=occurrences({...doc,url:'https://example.org/details?id=one&fbclid=feed'},muscat,now+1000);
 const different=occurrences({...doc,title:'Muscat road closure on a different street',url:'https://example.org/details?id=two'},muscat,now);
 assert.equal(original[0].id,repeat[0].id);
 assert.equal(merge(original,[...repeat,...different],now+1000).length,2);
});
