import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {evaluateBreakingRows, publicationTime} from '../src/services/breakingNewsIntelligence.js';
const now=1796567272828;
const row=(id,title,source,extra={})=>({id,title,source,sourceGroup:source,publishedAt:now-60000,publishedAtSource:'feed_published',...extra});
const groups=[
 {name:'new analytical follow-up cannot erase event or earn independent credit',rows:[row('event','Major earthquake hits coastal city buildings collapse','bbc',{publishedAt:now-120000}),row('analysis','Analysis: Major earthquake hits coastal city buildings collapse','ndtv')],expected:1,representative:'event',sources:1},
 {name:'publication seconds and explicit-zone ISO timestamps',rows:[row('a','Major earthquake hits coastal city buildings collapse','bbc',{publishedAt:String((now-60000)/1000)}),row('b','Major earthquake hits coastal city buildings collapse','ndtv',{publishedAt:new Date(now-120000).toISOString()})],expected:1,sources:2},
 {name:'contradictory provenance and zone-free or invalid calendar publication',rows:[row('a','Major earthquake hits coastal city','bbc',{timestampSource:' feed_updated '}),row('b','Major earthquake hits coastal city','ndtv',{publishedAt:'2026-12-06T12:00:00'}),row('c','Major earthquake hits coastal city','bbc',{publishedAt:'2026-11-31T12:00:00Z'})],expected:0},
 {name:'newer uncredited wire copy cannot inflate velocity beside independently credited Reuters reports',rows:[row('copy','Central bank announces unexpected interest rate reduction','ndtv',{summary:'The central bank announced its interest rate decision after a regular meeting on Thursday following a detailed review of economic indicators'}),row('credited','Central bank announces unexpected interest rate reduction','bbc',{byline:'Reuters',publishedAt:now-120000,summary:'The central bank announced its interest rate decision after a regular meeting on Thursday following a detailed review of economic indicators'}),row('wire','Central bank announces unexpected interest rate reduction','the_hindu',{byline:'Reuters',publishedAt:now-180000,summary:'The committee published a revised outlook and described a different inflation path for the next fiscal year'})],expected:0},
 {name:'equivalent reporting timestamps keep a stable representative without input ordering',rows:[row('b','Major earthquake hits coastal city buildings collapse','bbc'),row('a','Major earthquake hits coastal city buildings collapse','bbc')],expected:1,representative:'a',sources:1},
 {name:'out-of-range timezone minutes are rejected by both runtimes',rows:[row('a','Major earthquake hits coastal city buildings collapse','bbc',{publishedAt:'2026-12-06T12:00:00+00:60'})],expected:0},
 {name:'lightly edited unattributed syndicated report does not earn velocity',rows:[row('a','Central bank announces unexpected interest rate reduction','bbc',{summary:'The central bank announced the decision after its regular meeting on Thursday following a detailed review of domestic economic indicators and financial conditions'}),row('b','Central bank announces unexpected interest rate reduction','ndtv',{summary:'The central bank announced the decision after its regular meeting on Thursday following a detailed review of domestic economic indicators and financial conditions today'})],expected:0},

 {name:'genre framing is not a new breaking incident',rows:[row('a','Historical disaster | True Crime Reports','bbc',{summary:'The documentary looks at a deadly fire.'}),row('b','Bus operators under scrutiny for road accidents','ndtv',{summary:'Past crashes and safety concerns are reviewed.'}),row('c','Actor asks mayor if she will reform public transport after fatal crash','reuters')],expected:0},
 {name:'actual new disaster is not excluded by generic followup language',rows:[row('a','Major earthquake hits coastal city','bbc',{summary:'Officials say the rescue response is under scrutiny.'})],expected:1},
 {name:'same precise name bridges later fatal report, without granting renewed velocity',rows:[row('old','Cedar Valley pit chief reportedly targeted by gunmen','bbc',{summary:'Emergency officials say Mateo Rosales was killed in the attack.',publishedAt:now-100*60000}),row('new','Mine executive killed at Cedar Valley facility','ndtv',{summary:'Authorities confirmed that Mateo Rosales was killed.'})],expected:1,representative:'new',sources:2},
 {name:'two different fatalities sharing only a place stay distinct outside the velocity window',rows:[row('pit','Cedar Valley pit chief killed by gunmen','bbc',{summary:'Officials identified Mateo Rosales.',publishedAt:now-100*60000}),row('road','Driver killed in crash at Cedar Valley intersection','ndtv',{summary:'Officials identified Lucas Molina.'})],expected:2},
 {name:'filming an intense scene is not a violent event',rows:[row('film','Actor recalls shooting intense scene with co-star','bbc',{summary:'A still from the production.'})],expected:0},
 {name:'actual incident reporting near a shooting scene remains eligible',rows:[row('news','Police evacuate residents after explosion near shooting scene','bbc')],expected:1},
 {name:'named incident followup with transliteration and no renewed velocity credit',rows:[row('a','Regional mayor Nabil Sadiq killed in capital city crash','bbc',{publishedAt:now-2*3600000}),row('b','Regional mayor Nabeel Sadeeq killed in capital city crash','ndtv')],expected:1},
 {name:'incident followup with shared specific context',rows:[row('a','Rescue workers report explosion at northern copper mine','bbc',{summary:'Emergency response led by North Valley Rescue.'}),row('b','Northern copper mine explosion rescue operations continue','ndtv',{summary:'North Valley Rescue confirms operations.'})],expected:1},
 {name:'explicitly distinct occurrences stay separate',rows:[row('a','Regional mayor Nabil Sadiq killed in capital city crash','bbc',{city:'City A'}),row('b','Regional mayor Nabeel Sadeeq killed in capital city crash','ndtv',{city:'City B'})],expected:2},
 {name:'post-event return of remains and conflict commentary are not fresh incidents',rows:[row('handover','Government starts handover of remains of flood victims to families after DNA tests','bbc'),row('comment','Most conflict now taking place in grey zone below threshold of open war: Air Chief','ndtv')],expected:0},
 {name:'an actual new attack is not suppressed just for mentioning a grey zone',rows:[row('a','Major earthquake hits coastal city, rescue workers mark grey zone','bbc')],expected:1},
 {name:'political commentary is not a breaking event',rows:[row('a','Clock ticking for opposition leader to form new government','bbc'),row('b','Clock ticking for opposition leader to form new government','ndtv')],expected:0},
 {name:'official titles and figurative dispute do not trigger war severity',rows:[row('title','Secretary of War outlines Arctic security policy','bbc'),row('metaphor','Going to war: actor responds to alleged smear campaign','ndtv')],expected:0},
 {name:'actual attack is still recognized when official title appears in coverage',rows:[row('title','Secretary of War reports deadly military airstrike','bbc')],expected:1},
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
 if(g.representative)assert.equal(browser[0].id,g.representative,g.name);
 if(g.sources!==undefined)assert.equal(browser[0].sourceCount,g.sources,g.name);
 assert.deepEqual(projection(browser),projection(server[i]),g.name);
 assert.deepEqual(projection(evaluateBreakingRows([...g.rows].reverse(),now).items),projection(browser),g.name+' order');
 console.log('PASS',g.name);
}

const stamps=['2026-12-06T12:00:00.001999+00:00','2026-12-06T12:00:00.999999-00:30','2026-12-06T12:00:00+00:60','2026-12-06T12:00:00+24:00','2026-12-06T12:00:00+05:30'];
const times=spawnSync(process.env.PYTHON||'python3',['-c','import json,sys;sys.path.insert(0,"scripts");from breaking_news_core import publication_time;print(json.dumps([publication_time(x) for x in json.load(sys.stdin)]))'],{input:JSON.stringify(stamps),encoding:'utf8'});
assert.equal(times.status,0,times.stderr);
assert.deepEqual(stamps.map(publicationTime),JSON.parse(times.stdout),'fractional seconds and offset boundaries');
