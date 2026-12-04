import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {occurrences,merge} from './core.mjs';
import {eventSources} from './discovery.mjs';
import {civicViews,civicStatus} from '../../src/features/civic/civicProjection.js';
import {normalizeSnapshot,visibleNotices,civicPlannerItem} from '../../src/features/civic/civicService.js';
const {cities}=JSON.parse(fs.readFileSync(new URL('../../src/config/civic/cities.json',import.meta.url)));
const city=cities.find(c=>c.id==='muscat'),now=Date.parse('2026-12-04T14:56:53.002Z');
const title='Traffic diversions announced for Ironman Championship in Muscat, South Al Batinah';
const story={title,url:'https://news.google.com/rss/articles/ironman-fixture',source:'Times of Oman',publishedAt:'2026-12-03T10:18:00.000Z',firstSeenAt:'2026-12-04T09:38:07.970Z'};
const event={id:'387a4caf01b11b904e7a19a4',city:'Muscat',title:'Experience Oman IRONMAN Oman',eventStartAt:1796452200000,eventEndAt:1796514600000};
test('missed headline goes from city document to both tabs and Planner',()=>{
 const rows=occurrences(story,city,now,[event]);assert.equal(rows.length,1);assert.equal(rows[0].relatedEventId,event.id);
 const snapshot=normalizeSnapshot({schemaVersion:1,cityId:'muscat',fetchedAt:now,items:merge([],rows,now)},city);
 const view=civicViews(visibleNotices(snapshot,now),[],[]);
 assert.equal(view.civics.length,1);assert.equal(view.alerts.length,1);assert.equal(civicStatus(view.alerts[0],now),'Timing not stated');
 assert.equal(civicPlannerItem(view.alerts[0]).eventDateKey,null);
 assert.equal(visibleNotices(snapshot,event.eventStartAt).length,1);
 assert.match(decodeURIComponent(eventSources(city,[event],now)[0].url),/IRONMAN Oman/);
});
test('legacy city notices retained with exact duplicate removed',()=>{
 const row=occurrences(story,city,now,[event])[0],legacy={title,city:'Muscat',id:'old',category:'civic',link:story.url};
 const other={id:'chennai-old',title:'Chennai power cut',city:'Chennai',category:'civic'};
 const weather={id:'weather-old',title:'Muscat rain warning',city:'Muscat',category:'weather_alerts'};
 const v=civicViews([row],[legacy,other],[legacy,other,weather]);assert.equal(v.civics.length,2);assert.equal(v.alerts.length,3);assert.ok(v.alerts.includes(weather));assert.ok(v.civics.includes(other));
 assert.equal(civicViews([row],[],[],{civic:false,alerts:false}).alerts.length,0);
});
