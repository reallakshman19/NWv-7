import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {collect,parseFeed,parseArticle} from './acquisition.mjs';
import {enrichDocuments,joinDocuments,sourceResult} from './discovery.mjs';
import {occurrences,merge} from './core.mjs';
import {notRetired,retirement} from './lifecycle.mjs';
import {normalizeSnapshot,createCivicLoader,visibleNotices} from '../../src/features/civic/civicService.js';
import {civicFreshness} from '../../src/features/civic/civicFreshness.js';
import {civicViews,civicStatus} from '../../src/features/civic/civicProjection.js';

const readJson=async p=>JSON.parse(await fs.readFile(new URL(p,import.meta.url),'utf8'));
const [muscat,chennai]=(await readJson('../../src/config/civic/cities.json')).cities;
const captured=await readJson('./fixtures/muscat-20261205.json');
const base=Date.parse('2026-12-04T20:00:00Z'),hour=3600000;
const event={id:'ironman-2026',city:'Muscat',title:'Experience Oman IRONMAN Oman',eventStartAt:base+8*hour,eventEndAt:base+23*hour};
const originalUrl='https://omanobserver.om/article/1200597/oman/ironman-road-closures-in-muscat-and-barka-from-7-am-on-saturday';
const original={title:'IRONMAN road closures in Muscat and Barka on December 5, 2026',url:originalUrl,body:'Qurum to Al Bustan: 7 am to 10.30 am. Barka Bridge: 11 am to 6 pm.',publishedAt:base-hour};
const asRow=(doc,clock=base)=>occurrences(doc,muscat,clock,[event])[0];

test('the real published Oman incident enters Alerts with all eight independent restrictions',()=>{
 const now=Date.parse('2026-12-05T02:00:00Z');
 const snapshot=normalizeSnapshot(captured,muscat);
 const row=civicViews(visibleNotices(snapshot,now),[],[]).alerts.find(r=>/ironman/i.test(r.title));
 assert.equal(row.impactWindows.length,8);
 assert.match(row.scheduleSource.url,/1200597/);
 assert.match(row.impactWindows[0].segment,/Qurum.*Al Bustan/i);
 assert.equal(Math.min(...row.impactWindows.map(w=>w.startAt)),Date.parse('2026-12-05T03:00:00Z'));
 assert.equal(Math.max(...row.impactWindows.map(w=>w.endAt)),Date.parse('2026-12-05T14:00:00Z'));
 assert.ok(!visibleNotices(snapshot,row.expiresAt).some(r=>r.id===row.id));
});

test('revised route and hours on a new article keep identity and replace, not append, schedule',()=>{
 const old=asRow(original);
 const revision=asRow({url:'https://timesofoman.com/article/ironman-revision',title:'Revised IRONMAN road closures in Muscat December 5, 2026',body:'Qurum to Darsait Road: 9 am to 11 am.',publishedAt:base+hour},base+2*hour);
 const [row]=merge([old],[revision],base+2*hour);
 assert.equal(row.id,old.id);
 assert.equal(row.updateKind,'revised');
 assert.equal(row.updatedAt,base+hour);
 assert.equal(row.impactWindows.length,1);
 assert.equal(row.impactWindows[0].startAt,base+9*hour);
 assert.ok(!row.areas.includes('Al Bustan'));
 assert.doesNotMatch(row.description,/Barka/);
 assert.equal(merge([row],[{...old,lastSeenAt:base+3*hour}],base+3*hour)[0].impactWindows[0].startAt,base+9*hour);
 assert.equal(merge([row],[revision],base+3*hour)[0].updatedAt,base+hour);
});
test('postponement without replacement removes old window; new dated schedule and cancellation keep linkage',()=>{
 const old=asRow(original);
 const postponed=asRow({...original,url:'https://omanobserver.om/hold',title:'Muscat IRONMAN road closures postponed',body:'The December 5 closures at Qurum are postponed until further notice.',publishedAt:base+hour},base+2*hour);
 const [hold]=merge([old],[postponed],base+2*hour);
 assert.equal(hold.id,old.id);
 assert.equal(hold.status,'postponed');
 assert.deepEqual(hold.impactWindows,[]);
 const rescheduled=asRow({...original,url:'https://omanobserver.om/rescheduled',title:'Muscat IRONMAN road closures postponed from December 5 to December 6, 2026',body:'Qurum road closure rescheduled to December 6, 2026, 8 am to 11 am.',publishedAt:base+3*hour},base+4*hour);
 const [moved]=merge([hold],[rescheduled],base+4*hour);
 assert.equal(moved.id,old.id);
 assert.equal(moved.updateKind,'reinstated');
 assert.equal(moved.impactWindows.length,1);
 assert.equal(moved.impactWindows[0].startAt,base+32*hour);
 const cancellation=asRow({...rescheduled,url:'https://omanobserver.om/cancelled',title:'Muscat IRONMAN road closures have been cancelled',body:'Qurum closure will not go ahead.',publishedAt:base+5*hour},base+6*hour);
 const [closed]=merge([moved],[cancellation],base+6*hour);
 assert.equal(closed.id,old.id);
 assert.equal(civicStatus(closed,base+6*hour),'Cancelled');
 assert.deepEqual(closed.impactWindows,[]);
 const history=retirement([closed],{},base+6*hour);
 assert.equal(notRetired(old,history),false);
 assert.equal(notRetired(rescheduled,history),false);
 assert.equal(merge([closed],[old,rescheduled],base+7*hour)[0].status,'resolved');
 assert.equal(history.get('resolved:'+old.id),base+5*hour);
});
test('repeated occurrences stay distinct; an ambiguous revision cannot overwrite either one',()=>{
 const old=asRow(original);
 const second=asRow({...original,url:'https://example.org/repeated-ironman',title:'Road closures for IRONMAN in Muscat on December 6, 2026',body:'Qurum: 7 am to 10 am.'});
 assert.equal(merge([old],[second],base).length,2);
 const neither=asRow({...original,url:'https://example.org/unclear',title:'Revised Muscat IRONMAN traffic restrictions',body:'More information is expected.',publishedAt:base+hour},base+2*hour);
 const merged=merge([old,second],[neither],base+2*hour);
 assert.equal(merged.length,3);
 assert.equal(merged.find(r=>r.id===old.id).impactWindows.length,2);
 assert.equal(joinDocuments([original,{...original,url:'https://example.org/different',publishedAt:base+22*hour}],muscat).length,2);
});
test('checked-empty RSS is different from an unexpected HTTP 200 response',()=>{
 const source={id:'rss',url:'https://example.org/rss'};
 assert.deepEqual(parseFeed('<rss><channel></channel></rss>',source,base),[]);
 assert.throws(()=>parseFeed('<html><body>Temporary maintenance</body></html>',source,base),/feed format/);
});
test('officially dated article amendments are parsed without changing publication date',async()=>{
 const url='https://www.omanobserver.om/article/1200597/oman/closure';
 const modified=new Date(base+hour).toISOString(), pub=new Date(base-hour).toISOString();
 const text='<html><head><script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',headline:'Muscat IRONMAN road closures cancelled',datePublished:pub,dateModified:modified,articleBody:'Muscat IRONMAN road closures cancelled.'})+'</script></head><body><article><p>Muscat IRONMAN road closures cancelled.</p></article></body></html>';
 const article=parseArticle(text,url,{id:'observer'},base+2*hour);
 assert.equal(article.revisionAt,base+hour);
 assert.equal(article.publishedAt,base-hour);
 const [doc]=await enrichDocuments([{...original,url,source:'Oman Observer',sourceId:'observer'}],muscat,async()=>({url,text}),base+2*hour);
 assert.equal(asRow(doc,base+2*hour).status,'resolved');
});
test('Chennai listing → direct extraction → publisher snapshot → Alerts uses IST across midnight',async()=>{
 const source=chennai.sources.find(s=>s.id==='maalai-tamilnadu');
 const url='https://www.maalaimalar.com/news/tamilnadu/chennai-night-power-cut-test';
 const title='சென்னை மின்தடை on December 5, 2026';
 const page='<main><a href="'+url+'">'+title+'</a></main>';
 const text='<head><meta property="article:published_time" content="2026-12-04T21:00:00+05:30"></head><article><h1>'+title+'</h1><p>Anna Salai power outage 11 pm to 1 am.</p></article>';
 const docs=await collect(source,async target=>({url:target,text:target===source.url?page:text}),base);
 const rows=docs.flatMap(doc=>occurrences(doc,chennai,base));
 assert.equal(rows.length,1);
 const sourceStatus={[source.id]:sourceResult(null,{status:'fulfilled',value:docs},base)};
 const snapshot=normalizeSnapshot(JSON.parse(JSON.stringify({schemaVersion:1,cityId:chennai.id,fetchedAt:base,items:merge([],rows,base),sourceStatus})),chennai);
 const [row]=civicViews(visibleNotices(snapshot,base),[],[]).alerts;
 assert.equal(row.cityId,'chennai');
 assert.equal(row.impactWindows[0].startAt,Date.parse('2026-12-05T17:30:00Z'));
 assert.equal(row.impactWindows[0].endAt,Date.parse('2026-12-05T19:30:00Z'));
 assert.equal(civicFreshness(chennai,{snapshot},base,false).status,'checked');
});
test('a stale successful raw response cannot hide fresher Pages and an outage cannot erase a city cache',async()=>{
 const stale=base-5*hour;
 const data=(city,n)=>({schemaVersion:1,fetchedAt:n,cityId:city.id,items:[],sourceStatus:{feed:{state:'empty',checkedAt:n,lastSuccessAt:n,refreshMinutes:30},other:{state:'unchecked'}}});
 const known=data(muscat,base-hour/2);
 let failed=false;
 const loader=createCivicLoader({storage:()=>null,clock:()=>base,urls:c=>[c.id+'-raw',c.id+'-pages'],fetcher:async url=>{
  if(failed||url.startsWith('chennai'))throw Error('offline');
  return {ok:true,text:async()=>JSON.stringify(url.endsWith('raw')?data(muscat,stale):known)};
 }});
 const [m,c]=await Promise.all([loader.load(muscat),loader.load(chennai)]);
 assert.equal(m.snapshot.fetchedAt,known.fetchedAt);
 assert.equal(c.snapshot,null);
 assert.equal(civicFreshness(muscat,m,base,false).status,'partial');
 assert.equal(civicFreshness(chennai,c,base,false).status,'unconfirmed');
 assert.equal(civicFreshness(muscat,m,base+5*hour,false).status,'earlier');
 failed=true;
 const cache=await loader.load(muscat,{force:true});
 assert.ok(cache.fromCache&&cache.error);
 assert.equal(cache.snapshot.fetchedAt,known.fetchedAt);
});
test('an undated edit on a stable article cannot oscillate back to a seen old schedule',()=>{
 const start=asRow(original);
 const at=base+hour;
 const change=asRow({...original,body:'Qurum to Darsait Road: 9 am to 11 am.'},at);
 const [updated]=merge([start],[change],at);
 assert.equal(updated.updateKind,'revised');
 assert.equal(merge([updated],[asRow(original,at+hour)],at+hour)[0].impactWindows.length,1);
});
test('same-publisher Chennai cancellation links only the named locality on the referenced date',()=>{
 const pub={source:'Publisher',publishedAt:base-hour};
 const old=occurrences({...pub,url:'https://example.org/power-chennai-a',title:'Chennai power outage on December 5, 2026',body:'Anna Salai power cut, 9 am to 2 pm.'},chennai,base)[0];
 const b=occurrences({...pub,url:'https://example.org/power-chennai-b',title:'Chennai power outage on December 6, 2026',body:'Anna Salai power cut, 9 am to 2 pm.'},chennai,base)[0];
 const end=occurrences({...pub,publishedAt:base+hour,url:'https://example.org/power-chennai-a-cancelled',title:'Chennai Anna Salai December 5 power cuts have been cancelled'},chennai,base+hour)[0];
 const rows=merge([old,b],[end],base+hour);
 assert.equal(rows.length,2);
 assert.equal(rows.find(r=>r.id===old.id).status,'resolved');
 assert.equal(rows.find(r=>r.id===b.id).status,'notice');
});
test('producer refresh failure in one city cannot block or replace the other city or its prior bytes',async()=>{
 const {publishCities}=await import('./publish.mjs');
 const {tmpdir}=await import('node:os'),{join}=await import('node:path');
 const output=await fs.mkdtemp(join(tmpdir(),'civic-partial-'));
 const input=city=>({schemaVersion:1,cityId:city.id,fetchedAt:base,items:[]});
 try{
  const file=join(output,'chennai.json');
  const original=JSON.stringify({...input(chennai),fetchedAt:base-hour});
  await fs.writeFile(file,original);
  const {manifest}=await publishCities({cities:[muscat,chennai],output,now:base,collectCity:async(city,prev)=>{
   if(city===chennai){assert.equal(prev.fetchedAt,base-hour);throw Error('isolated collection failure');}
   return input(city);
  },onError:()=>{}});
  assert.deepEqual(manifest.cities.map(c=>c.publication),['updated','unchanged']);
  assert.equal(JSON.parse(await fs.readFile(join(output,'muscat.json'),'utf8')).fetchedAt,base);
  assert.equal(await fs.readFile(file,'utf8'),original);
 }finally{await fs.rm(output,{recursive:true,force:true});}
});
