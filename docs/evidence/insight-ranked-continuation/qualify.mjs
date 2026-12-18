import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const imports=p=>import(pathToFileURL(path.resolve(p)));
const {prepareProspectivePibMineIntake}=await imports('scripts/news-intelligence/replay-pib-mine-reference.mjs');
const d='/tmp/combo-proof', f=d+'/sources/',j=p=>JSON.parse(fs.readFileSync(p,'utf8')), hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const v=j(f+'versions.json'), frozen=j(d+'/pinned/manifest.json');
const cap=(k,url,fi)=>{const x=v[k],file=fi??x?.file;const b=fs.readFileSync(f+file);if(x?.sha256)assert.equal(hash(b),x.sha256);return {url:url??x?.url,observedAt:x?.observedAt??Math.ceil(fs.statSync(f+file).mtimeMs),pageSha256:hash(b),html:b.toString('utf8')};};
const source={official:cap('pib'),other:cap('pmo'),analyst:cap('locals'),later:cap('ap','https://apnews.com/article/caad8496470761ed5377c892d8fa0ab6','ap.html'),early:cap('derivative','https://publicfeed.in/orders/PIB-2349197','derivative.html'),referenceMs:Date.now()};
const seed=prepareProspectivePibMineIntake(source).authority[0];assert.ok(seed);
const anchors=new Map(j(d+'/pinned-report-projections.json'));
const alt=j(f+'alternate-versions.json');
const m=j(d+'/pinned/'+frozen.candidatePool.file).stories;
const rowById=new Map(m.map(x=>[x.id,x]));
const idFor=k=>k.startsWith('alt')?alt[Number(k.slice(3))].id:frozen.stories[Number(k.slice(4))-1].id;
const entries={slot2:[1,2,5],slot5:[18],slot7:[2],slot8:[35],slot10:[1,8],
 alt0:[7],alt1:[17],alt3:[1,11],alt4:[59],alt5:[7],alt6:[33],alt7:[122],alt8:[11,12],alt9:[28],alt10:[11,12],alt11:[10,14,20],alt12:[12],alt13:[2,16],alt14:[11,12],alt16:[11],alt19:[92]};
const index=(k,xx)=>{const x=j(f+k+'.survey.json');const bytes=fs.readFileSync(f+x.captures.file);assert.equal(hash(bytes),x.captures.sha256);return [x,xx.map(i=>{assert.ok(x.ps[i]);return x.ps[i]})];};
const claim=(k,indices)=>{const [x,spans]=index(k,indices);const row=rowById.get(idFor(k)), p=anchors.get(row.anchorUrl);assert.ok(row&&p);
 const s=spans.join('\n');assert.match(s,/\bChinakuri\s+(?:No[.]?\s*|Number\s+)?3\b/iu);assert.match(s,/\b(explosion|blast)\b/iu);
 assert.ok(!/\b(?:1958|2010|2023|anniversary)\b/iu.test(s));
 const explicit=/\b(?:13(?:th)? December|December 13(?:th)?)\b/iu.test(s);
 if(!explicit){
  assert.match(s,/\bSunday\b/iu);
  const inTimezone=new Date(p.publishedAt+(/timesofoman\.com/.test(row.anchorUrl)?240:330)*60000).toISOString().slice(0,10);
  const dayDiff=(Date.parse(inTimezone)-Date.parse(seed.occurrenceDate))/86400000;
  assert.ok(dayDiff>=1&&dayDiff<=5);
  assert.equal(new Date(seed.occurrenceDate).getUTCDay(),0);
 }
 return {reportId:row.anchorUrl,occurrenceKey:seed.occurrenceKey,facilityId:seed.facilityId,unitId:seed.unitId,occurrenceDate:seed.occurrenceDate,incidentType:seed.incidentType,
  asOfStatus:'verified',role:'reviewed-report',observedAt:x.captures.observedAt,sourceVersion:x.captures.sha256,sourceUrl:x.captures.url,
  review:{candidateId:row.id,basis:explicit?'explicit dated scope':'source-local weekday and verified date',spanSha256:hash(s)}};
};
const held=Object.keys(entries).filter(k=>{
 try{claim(k,entries[k]);return false;}catch(e){console.error(k,e.message);return true;}
});
const claims=Object.entries(entries).filter(([k])=>!held.includes(k)).map(([k,xx])=>claim(k,xx));
// Review a procedural follow-up via a named, dated police report. Match the
// same arrested person, employer, case ordinal and mine before attaching.
const {JSDOM}=await imports('node_modules/jsdom/lib/api.js');
const bridge=cap('arrest-bridge','https://indianexpress.com/article/cities/kolkata/bengal-chinakuri-coal-mine-blast-manager-arrest-rescue-operation-11009592/','arrest-bridge.html');
const w=new JSDOM(bridge.html).window;
const bridgeText=[...w.document.querySelectorAll('.story_details [id^=translation-content-body-] p')].slice(0,3).map(x=>x.textContent.replace(/\s+/gu,' ').trim()).join(' ');
w.close();
assert.match(bridgeText,/December 13.*blast/iu);
assert.match(bridgeText,/Chinakuri/iu);
const person=bridgeText.match(/According to the police, ([\p{Lu}][\p{L}]+ [\p{Lu}][\p{L}]+), the manager of Innovative Mining Projects Private Limited/iu)?.[1];
assert.ok(person);assert.match(bridgeText,/third person to be arrested/iu);
const [arrestSrc,arrestSpans]=index('alt15',[25,27,29]);
const arrest=arrestSpans.join(' ');
assert.ok(arrest.includes(person));assert.match(arrest,/third (?:person|accused)/iu);
assert.match(arrest,/Innovative Mining Projects Private Limited/iu);
assert.match(arrest,/Chinakuri No[.] 3 mine in Kulti/iu);
const arrestRow=rowById.get(idFor('alt15'));
claims.push({reportId:arrestRow.anchorUrl,occurrenceKey:seed.occurrenceKey,facilityId:seed.facilityId,unitId:seed.unitId,occurrenceDate:seed.occurrenceDate,incidentType:seed.incidentType,
 asOfStatus:'verified',role:'reviewed-procedural-update',observedAt:Math.max(arrestSrc.captures.observedAt,bridge.observedAt),
 sourceVersion:arrestSrc.captures.sha256,sourceUrl:arrestSrc.captures.url,
 review:{candidateId:arrestRow.id,basis:'named procedural event corroborated against a dated source report',spanSha256:hash(arrest),
  corroboration:{url:bridge.url,observedAt:bridge.observedAt,sourceVersion:bridge.pageSha256,spanSha256:hash(bridgeText)}}});
const old=index('slot5',[1,3,18]),dt=index('alt9',[3,28]),op=index('ians',[2,3,5]),ht=index('ht',[4,6,10,12]);
const changed=(pairs,regex)=>assert.match(pairs[1].join('\n'),regex);
changed(old,/climbed to 33/iu); changed(old,/located 15 more/iu);
changed(dt,/Eighteen bodies were located.*including three/iu);
changed(op,/Three \(03\) more bodies have been located.*Toll reaches 36.*recover the bodies/iu);
changed(op,/issued by Coal India Limited.*Eastern Coalfields Limited/iu);
changed(ht,/15 bodies were located.*three more bodies were spotted.*climbed to 36.*senior police official/iu);
changed(ht,/Chinakuri 3 mine/iu);changed(ht,/explosion at the mine on December 13/iu);
const opPublished=Date.parse(op[0].dates.find(x=>x.includes('15:46:31')));
const htPublished=Date.parse(ht[0].dates.find(x=>x.startsWith('2026-12-17')));
assert.ok(Number.isFinite(htPublished)&&Number.isFinite(opPublished)&&htPublished>opPublished);
const updateRow=rowById.get(idFor('alt9')), oldLead=frozen.stories[1], oldObserved=anchors.get(frozen.stories[4].anchorUrl);
assert.ok(claims.some(c=>c.reportId===updateRow.anchorUrl)&&claims.some(c=>c.reportId===oldLead.anchorUrl));
const observation=Math.max(seed.verifiedAt,...[old,dt,op,ht].map(([x])=>x.captures.observedAt),...claims.map(x=>x.observedAt));
const reviewedDelta={eventId:seed.incidentId,kind:'located-fatalities',anchorUrl:oldLead.anchorUrl,updateUrl:updateRow.anchorUrl,
 before:{totalReported:33,locatedInLatestOperation:15,publishedAt:oldObserved.publishedAt},
 after:{totalReported:36,locatedInLatestOperation:18,publishedAt:opPublished},
 repeated:{totalReported:36,locatedInLatestOperation:18,publishedAt:htPublished},
 observedAt:observation,freshnessState:'new-locations-not-new-recoveries',provenance:[old,dt,op,ht].map(([x,ps])=>({url:x.captures.url,observedAt:x.captures.observedAt,sourceSha256:x.captures.sha256,reviewedSpansSha256:hash(ps.join('\n'))}))};
assert.ok(reviewedDelta.after.publishedAt>reviewedDelta.before.publishedAt);
assert.ok(reviewedDelta.observedAt>frozen.referenceMs);
fs.writeFileSync(d+'/reviewed-input.json',JSON.stringify({seed,claims,reviewedDelta,held,observation},null,2));
console.log(JSON.stringify({claims:claims.length,held,observation:new Date(observation),after:new Date(opPublished),previous:new Date(oldObserved.publishedAt)},null,2));
