import test from 'node:test';
import assert from 'node:assert/strict';
import {occurrences,merge} from './core.mjs';
import {joinDocuments} from './discovery.mjs';
const now=Date.parse('2026-12-04T15:00:00Z');
const muscat={id:'muscat',name:'Muscat',country:'OM',timezone:'Asia/Muscat',aliases:['Muscat','Qurum','Barka'],corridors:[]};
const chennai={id:'chennai',name:'Chennai',country:'IN',timezone:'Asia/Kolkata',aliases:['Chennai'],corridors:[]};
test('related event coverage coalesces distinct headlines, retaining richer published schedule',()=>{
 const event={id:'race',city:'Muscat',title:'Coastal triathlon',eventStartAt:now+3600000,eventEndAt:now+86400000};
 const a=occurrences({title:'Coastal triathlon road closures in Muscat',url:'https://example.org/a',source:'A',publishedAt:now-3600000},muscat,now,[event]);
 const b=occurrences({title:'Traffic restrictions announced for Coastal triathlon in Muscat December 5, 2026',url:'https://example.org/b',source:'B',publishedAt:now,body:'Qurum 7 am to 10 am. Barka 11 am to 6 pm.'},muscat,now,[event]);
 const rows=merge(a,b,now);assert.equal(rows.length,1);assert.equal(rows[0].impactWindows.length,2);assert.equal(rows[0].sources.length,2);
});
test('publisher suffix does not create a second notice',()=>{
 const docs=[{title:'Power cuts in Chennai',source:'Local Daily',url:'https://example.org/a',publishedAt:now},{title:'Power cuts in Chennai - Local Daily',source:'Local Daily',url:'https://news.google.com/rss/a',publishedAt:now}];
 assert.equal(joinDocuments(docs,chennai).length,1);
});
test('warning elsewhere in compound headline is not a local warning',()=>{
 const rows=occurrences({title:'Heavy rain alert for four districts today; Chennai to have cloudy skies',url:'https://example.org/a',publishedAt:now},chennai,now);
 assert.equal(rows.length,0);
});
