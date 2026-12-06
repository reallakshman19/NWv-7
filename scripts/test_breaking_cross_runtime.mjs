import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {evaluateBreakingRows} from '../src/services/breakingNewsIntelligence.js';
const now=1796567272828;
const row=(id,title,source,extra={})=>({id,title,source,sourceGroup:source,publishedAt:now-60000,publishedAtSource:'feed_published',...extra});
const groups=[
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
