import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {JSDOM}=await import(pathToFileURL(path.resolve('node_modules/jsdom/lib/api.js')));
const root=path.resolve(process.env.INSIGHT_REVIEW_ROOT??'/tmp/combo-proof'), file=(n)=>path.join(root,n);
const j=p=>JSON.parse(fs.readFileSync(file(p),'utf8')), digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const baseline=j('pre-ndtv-reviewed-input.json'), {seed}=baseline;
const frozen=j('pinned/manifest.json'), pool=j('pinned/'+frozen.candidatePool.file).stories;
const original=pool.find(r=>r.anchorUrl.match(/\/.*-12470550$/u));
assert.ok(original);
function articleKey(address){
 try{const u=new URL(address);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||
     (u.hash&&u.hash!=='#publisher=newsstand'))return null;
  return u.hostname.replace(/^www\./u,'')+u.pathname.replace(/\/$/u,'');
 }catch{return null;}
}
const normalize=s=>String(s??'').replace(/\s+/gu,' ').trim();
function assess(bytes, originalUrl, referenceDate){
 const doc=new JSDOM(bytes.toString('utf8')).window;
 try {
  const sourceKey=articleKey(originalUrl);
  const direct=[...doc.document.querySelectorAll('a[href]')].filter(a=>sourceKey&&articleKey(a.getAttribute('href'))===sourceKey);
  if(!direct.length)return null;
  const paragraphs=[...doc.document.querySelectorAll('p')];
  const datePattern=/\bnight of the incident that is December (\d{1,2})\b/iu;
  const scopePattern=/\b(?:explosion|blast)\b[^.!?;]{0,160}\bAsansol\b[^.!?;]{0,80}\bChinakuri No[.]\s*3 colliery\b[^!?;]{0,180}\b(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/iu;
  const weekday=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][new Date(referenceDate+'T00:00:00Z').getUTCDay()];
  const possibilities=[];
  for(const p of paragraphs){
   const date=normalize(p.textContent),dm=date.match(datePattern);
   if(!dm||Number(dm[1])!==Number(referenceDate.slice(-2)))continue;
   let next=p.nextElementSibling;
   for(let step=0;step<3&&next;step++,next=next.nextElementSibling){
    if(next.tagName!=='P')continue;
    const scoped=normalize(next.textContent);
    if(scopePattern.test(scoped)&&new RegExp('\\b'+weekday+'\\b','iu').test(scoped)&&!/(1958|2010|separate explosion|hypothetical)/iu.test(scoped))
      possibilities.push({datedSpanSha256:digest(date),scopedSpanSha256:digest(scoped)});
   }
  }
  return possibilities.length===1?possibilities[0]:null;
 }finally{doc.close();}
}
const inputs=[['kiosk','https://kiosknews.app/article/93fa8f392572944d'],
 ['mv','https://www.maanbumiguvetpaalar.in/news/bengal-coal-mine-tragedy-updates-18-dead-40-trapped-as-rescuers-battle-methane-gas-b3k2ts']];
const raw=inputs.map(([name,url])=>{const fn=file('sources/'+name+'.html');return {url,observedAt:Math.ceil(fs.statSync(fn).mtimeMs),bytes:fs.readFileSync(fn)};});
const supports=raw.map(({url,observedAt,bytes})=>({url,observedAt,sourceVersion:digest(bytes),assessment:assess(bytes,original.anchorUrl,seed.occurrenceDate)}));
assert.ok(supports.every(x=>x.assessment&&x.observedAt>frozen.referenceMs));
assert.deepEqual(supports[0].assessment,supports[1].assessment,'Replicas disagree on exact incident paragraphs');
const wrongLink=Buffer.from(raw[0].bytes.toString('utf8').replaceAll('12470550','12470551'));
const wrongDate=Buffer.from(raw[0].bytes.toString('utf8').replaceAll('night of the incident that is December 13','night of the incident that is December 16'));
const wrongUnit=Buffer.from(raw[0].bytes.toString('utf8').replaceAll('Chinakuri No. 3 colliery of','Chinakuri No. 2 colliery of'));
assert.equal(assess(wrongLink,original.anchorUrl,seed.occurrenceDate),null);
assert.equal(assess(wrongDate,original.anchorUrl,seed.occurrenceDate),null);
assert.equal(assess(wrongUnit,original.anchorUrl,seed.occurrenceDate),null);
const observedAt=Math.max(...supports.map(x=>x.observedAt));
const newClaim={reportId:original.anchorUrl,sourceUrl:original.anchorUrl,sourceVersion:digest(JSON.stringify(supports.map(x=>x.sourceVersion))),
 observedAt,asOfStatus:'verified',role:'reviewed-publisher-copy',occurrenceKey:seed.occurrenceKey,facilityId:seed.facilityId,unitId:seed.unitId,occurrenceDate:seed.occurrenceDate,incidentType:seed.incidentType,
 review:{candidateId:original.id,basis:'publisher URL and matched dated occurrence text across two republications; not independent corroboration and not original bytes',
   replicaEvidence:supports,independentAuthorityVotes:0,originalDirectCapture:false}};
assert.ok(!baseline.claims.some(x=>x.reportId===newClaim.reportId));
const out={...baseline,claims:[...baseline.claims,newClaim],observation:Math.max(baseline.observation,observedAt)};
fs.writeFileSync(file('reviewed-input.json'),JSON.stringify(out,null,2)+'\n');
fs.writeFileSync(file('ndtv-trace.json'),JSON.stringify({scope:{facilityId:seed.facilityId,unitId:seed.unitId,occurrenceDate:seed.occurrenceDate},review:newClaim.review,canonical:original.anchorUrl,
 originalCaptureHttpStatus:403,archiveCutoff:frozen.referenceMs,observedAt,controls:{wrongDocument:false,wrongDate:false,wrongUnit:false}},null,2)+'\n');
console.log('matched two copies to one publisher URL; no extra authority votes');
