import test from 'node:test';
import assert from 'node:assert/strict';
import {occurrences,merge,dates,impactWindows} from './core.mjs';
import {clockRanges,partialClocks} from './schedule.mjs';
import {parseArticle} from './acquisition.mjs';
import {articleCandidates,enrichDocuments} from './discovery.mjs';
const now=Date.parse('2026-12-04T15:00:00Z'), city={id:'muscat',name:'Muscat',timezone:'Asia/Muscat',country:'OM',aliases:['Muscat','Qurum','Al Bustan','Ruwi','Barka'],corridors:[],publisherDomains:['omanobserver.om'],articleVariants:[{domain:'omanobserver.om',pathPattern:'^/article/(\\d+)(?:/|$)',pathTemplate:'/ampArticle/$1'}]};
test('article variant retains schedule-rich article',async()=>{
 const url='https://www.omanobserver.om/article/123/oman/example';
 const title='Road closures in Muscat';
 const rows=await enrichDocuments([{url,title,source:'Oman Observer',publishedAt:now}],city,async u=>({url:u,text:u.includes('/ampArticle/')?'<article><h1>'+title+'</h1><p>Road closures on Saturday December 5. Qurum to Al Bustan from 7 am to 10.30 am. Ruwi to Barka from 9 am to 3 pm.</p></article>':'<h1>'+title+'</h1>'}),now);
 assert.equal(articleCandidates(url,city).length,2);
 assert.equal(occurrences(rows[0],city,now)[0].impactWindows.length,2);
});
test('partial timing never invents closure end',()=>{
 assert.deepEqual(partialClocks('from 7 am on Saturday'),['from 7 am']);
 assert.equal(clockRanges('7–10 am')[0].end,600);
 assert.equal(clockRanges('7 am to 10.30 am')[0].end,630);
});
test('eight independent restriction windows, location segments and date precision',()=>{
 const text='Qurum to Al Bustan closes from 7 am to 10.30 am. Ruwi to Barka closes from 7.30 am to 12.30 pm. Zone C from 8.15 am to 1 pm. Zone D from 9 am to 1.45 pm. Zone E from 9.45 am to 3 pm. Return route F from 9 am to 4.30 pm. Zone G from 10 am to 5.15 pm. Zone H from 11 am to 6 pm.';
 const windows=impactWindows(text,['2026-12-05'],city.timezone,city.aliases);
 assert.equal(windows.length,8);assert.ok(windows[0].areas.includes('Qurum'));assert.ok(windows[1].areas.includes('Ruwi'));assert.equal(windows.at(-1).endAt,Date.parse('2026-12-05T14:00:00Z'));
});
test('compound headline not promoted by legacy city scope',()=>{
 const rows=occurrences({title:'Heavy rain alert for four districts; Muscat to have cloudy skies',url:'https://example.org/a',publishedAt:now,scope:'city'},city,now);
 assert.equal(rows.length,0);
});
test('local-language weekday extraction',()=>{
 assert.deepEqual(dates('சென்னையில் வரும் சனிக்கிழமை மின்தடை',now,'Asia/Kolkata'),['2026-12-05']);
});
test('structured article body and individual paragraph boundaries',()=>{
 const r=parseArticle('<script type="application/ld+json">{"@type":"NewsArticle","headline":"Road closures in Muscat","articleBody":"Qurum road closes from 7 am to 10 am. Barka road closes from 11 am to 6 pm."}</script>','https://example.org/a',{id:'x'},now);
 assert.match(r.body,/Qurum/);
});
