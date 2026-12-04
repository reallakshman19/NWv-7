import test from 'node:test';
import assert from 'node:assert/strict';
import {listingLinks,collect} from './acquisition.mjs';
import {impactWindows,occurrences} from './core.mjs';
const now=Date.parse('2026-12-04T15:00:00Z'),city={id:'muscat',name:'Muscat',timezone:'Asia/Muscat',aliases:['Muscat'],corridors:[]};
test('publisher mirror and article links share configured domain scope',async()=>{
 const source={id:'mirror',mode:'listing',url:'https://cdn.timesofoman.com/category/transport',domains:['timesofoman.com'],timezone:'Asia/Muscat',linkPattern:'/article/'};
 const listing='<article><time>Thursday 03/December/2026 20:12 PM</time><a href="https://timesofoman.com/article/1">Traffic restrictions in Muscat</a><p>Road closures announced.</p></article><a href="https://external.example/article/2">Road closures in Muscat</a>';
 const rows=listingLinks(listing,source);assert.equal(rows.length,1);assert.equal(rows[0].publishedAt,Date.parse('2026-12-03T16:12:00Z'));
 const collected=await collect(source,async url=>({url,text:url===source.url?listing:'<article><h1>Traffic restrictions in Muscat</h1><p>Road closures on December 5, 2026, from 7 am to 6 pm.</p></article>'}),now);
 assert.equal(collected.length,1);assert.equal(collected[0].publishedAt,Date.parse('2026-12-03T16:12:00Z'));
 assert.equal(occurrences(collected[0],city,now)[0].impactWindows[0].endAt,Date.parse('2026-12-05T14:00:00Z'));
});
test('separate stated dates never become a fabricated continuous closure',()=>{
 const windows=impactWindows('December 5 and December 7',['2026-12-05','2026-12-07'],city.timezone);
 assert.equal(windows.length,2);assert.ok(windows[0].endAt<windows[1].startAt);
});
