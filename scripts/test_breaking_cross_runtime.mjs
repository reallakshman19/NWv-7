import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {evaluateBreakingRows} from '../src/services/breakingNewsIntelligence.js';
const now=1796567272828;
const row=(id,title,source,extra={})=>({id,title,source,sourceGroup:source,publishedAt:now-60000,publishedAtSource:'feed_published',...extra});
const groups=[
 {name:'genre framing is not a new breaking incident',rows:[row('a','Historical disaster | True Crime Reports','bbc',{summary:'The documentary looks at a deadly fire.'}),row('b','Bus operators under scrutiny for road accidents','ndtv',{summary:'Past crashes and safety concerns are reviewed.'}),row('c','Actor asks mayor if she will reform public transport after fatal crash','reuters')],expected:0},
 {name:'actual new disaster is not excluded by generic followup language',rows:[row('a','Major earthquake hits coastal city','bbc',{summary:'Officials say the rescue response is under scrutiny.'})],expected:1},
 {name:'named incident followup with transliteration and no renewed velocity credit',rows:[row('a','Regional mayor Nabil Sadiq killed in capital city crash','bbc',{publishedAt:now-2*3600000}),row('b','Regional mayor Nabeel Sadeeq killed in capital city crash','ndtv')],expected:1},
 {name:'incident followup with shared specific context',rows:[row('a','Rescue workers report explosion at northern copper mine','bbc',{summary:'Emergency response led by North Valley Rescue.'}),row('b','Northern copper mine explosion rescue operations continue','ndtv',{summary:'North Valley Rescue confirms operations.'})],expected:1},
 {name:'explicitly distinct occurrences stay separate',rows:[row('a','Regional mayor Nabil Sadiq killed in capital city crash','bbc',{city:'City A'}),row('b','Regional mayor Nabeel Sadeeq killed in capital city crash','ndtv',{city:'City B'})],expected:2},
 {name:'political commentary is not a breaking event',rows:[row('a','Clock ticking for opposition leader to form new government','bbc'),row('b','Clock ticking for opposition leader to form new government','ndtv')],expected:0},
 {name:'routine military monitoring',rows:[row('monitor','Military detects aircraft and vessels','the_hindu',{summary:'Coastal missile systems were deployed to monitor activities.'})],expected:0},
 {name:'routine local injury',rows:[row('police','Drug case accused injured in police encounter','ndtv')],expected:0},
 {name:'major disaster',rows:[row('a','Major earthquake hits region, buildings collapse','bbc',{url:'https://bbc.com/news/a'}),row('b','Earthquake strikes region as buildings collapse','the_hindu',{url:'https://thehindu.com/news/b',publishedAt:now-120000})],expected:1},
 {name:'syndicated velocity',rows:[row('a','Central bank announces unexpected interest rate reduction','bbc',{byline:'Reuters'}),row('b','Central bank announces unexpected interest rate reduction','ndtv',{summary:'By Reuters'})],expected:0},
 {name:'ambiguous publication',rows:[row('a','Major earthquake hits region','bbc',{publishedAtSource:'updated_parsed'}),row('b','Major earthquake hits region','ndtv',{publishedAt:now+1})],expected:0},
 {name:'semantic query conflict',rows:[row('a','Central bank announces unexpected interest rate reduction','a',{url:'https://example.org/news?id=1'}),row('b','Central bank announces unexpected interest rate reduction','b',{url:'https://example.org/news?id=2'})],expected:0},
 {name:'publisher alias and duplicate url',rows:[row('a','Central bank announces unexpected interest rate reduction','bbc',{url:'https://bbc.com/news/a?utm_source=rss'}),row('b','Central bank announces unexpected interest rate reduction','bbc_world',{url:'https://www.bbc.com/news/a'})],expected:0}
];
const py=spawnSync(process.env.PYTHON||'python3',['-c','import json,sys;sys.path.insert(0,"scripts");from breaking_news_core import build_breaking_items;d=json.load(sys.stdin);print(json.dumps([build_breaking_items(g["rows"],d["now"]) for g in d["groups"]]))'],{input:JSON.stringify({now,groups}),encoding:'utf8'});
assert.equal(py.status,0,py.stderr);
const server=JSON.parse(py.stdout);
const projection=rows=>rows.map(({id,breakingScore,breakingReasons,sourceCount,allSources,firstSeen})=>({id,breakingScore,breakingReasons,sourceCount,allSources,firstSeen}));
for(const [i,g] of groups.entries()){
 const browser=evaluateBreakingRows(g.rows,now).items;
 assert.equal(browser.length,g.expected,g.name);
 assert.deepEqual(projection(browser),projection(server[i]),g.name);
 assert.deepEqual(projection(evaluateBreakingRows([...g.rows].reverse(),now).items),projection(browser),g.name+' order');
 console.log('PASS',g.name);
}
