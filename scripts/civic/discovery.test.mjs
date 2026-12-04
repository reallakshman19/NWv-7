import test from 'node:test';
import assert from 'node:assert/strict';
import {eventSources,joinDocuments,enrichDocuments,sourceDue,sourceResult} from './discovery.mjs';
const now=Date.parse('2026-12-04T15:00:00Z'),city={name:'Muscat',country:'OM',publisherDomains:['timesofoman.com']};
test('event discovery city/time scoped and not an alert by itself',()=>{
 const events=[{id:'a',city:'Muscat',title:'City marathon',eventStartAt:now+3600000},{id:'b',city:'Chennai',title:'Marathon',eventStartAt:now+3600000},{id:'c',city:'Muscat',title:'Book club',eventStartAt:now+3600000}];
 const rows=eventSources(city,events,now);assert.equal(rows.length,1);assert.equal(rows[0].eventId,'a');assert.match(decodeURIComponent(rows[0].url),/marathon/);
});
test('publisher article preferred to same Google headline',()=>{
 const base={title:'Road closures in Muscat',source:'Times of Oman',firstSeenAt:now};
 const rows=joinDocuments([{...base,url:'https://news.google.com/rss/a'},{...base,url:'https://timesofoman.com/a',body:'7 am to 6 pm'}],city);
 assert.equal(rows.length,1);assert.equal(rows[0].url,'https://timesofoman.com/a');
});
test('enrichment falls back and ignores arbitrary hosts',async()=>{
 const docs=[{title:'Road closures in Muscat',url:'https://timesofoman.com/a'},{title:'Road closures in Muscat',url:'https://unconfigured.example/a'}];
 let reads=0;const rows=await enrichDocuments(docs,city,async()=>{reads++;throw Error('timeout');},now);
 assert.equal(reads,1);assert.deepEqual(rows,docs);
});
test('bounded backoff independent by source',()=>{
 const s={refreshMinutes:30};const failure=sourceResult(null,{status:'rejected',reason:Error('timeout')},now);
 assert.equal(sourceDue(s,failure,now+60000),false);assert.equal(sourceDue(s,failure,now+30*60000),true);
 const success=sourceResult(failure,{status:'fulfilled',value:[]},now);assert.equal(success.failures,0);assert.equal(success.state,'empty');
});
