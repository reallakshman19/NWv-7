import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFeed} from './acquisition.mjs';
import {occurrences,merge} from './core.mjs';
import {civicStatus} from '../../src/features/civic/civicProjection.js';
const city={id:'muscat',name:'Muscat',country:'OM',timezone:'Asia/Muscat',aliases:['Muscat','Qurum'],corridors:[]};
const now=Date.parse('2026-12-04T15:00:00Z');
test('missing common RSS namespace declaration recovers real entries',()=>{
 const xml='<rss version="2.0"><channel><atom:link href="https://example.org/feed"/><item><title>Traffic diversions in Muscat</title><link>https://example.org/a</link><pubDate>Fri, 04 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>';
 assert.equal(parseFeed(xml,{id:'publisher',url:'https://example.org/feed'},now).length,1);
});
test('same source restoration replaces active notice and stale copy cannot resurrect it',()=>{
 const base={title:'Road closures in Muscat December 5, 2026',url:'https://example.org/notice',publishedAt:now-60000,body:'7 am to 6 pm'};
 const active=occurrences(base,city,now),resolved=occurrences({...base,title:'Road closures lifted in Muscat',body:'',publishedAt:now},city,now);
 assert.equal(resolved[0].status,'resolved');
 const [r]=merge(active,resolved,now);assert.equal(civicStatus(r,now),'Resolved / lifted');
 assert.equal(merge([r],active,now)[0].status,'resolved');
});
