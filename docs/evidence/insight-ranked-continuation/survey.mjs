import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const {JSDOM}=await import(pathToFileURL(path.resolve('node_modules/jsdom/lib/api.js')));
const D='/tmp/combo-proof/sources/', j=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const cap=j(D+'versions.json'), alt=j(D+'alternate-versions.json'), urls=j(D+'urls.json');
const dat=[...[2,3,5,7,8,10].map(i=>['slot'+i,cap['slot'+i]]),...alt.map((a,i)=>['alt'+i,a]),...['ians','ht','dt36','pib','pmo'].map(k=>[k,cap[k]])];
const mk=x=>String(x??'').replace(/\s+/gu,' ').trim();const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const u=/\bChinakuri\s+(?:No[.]?\s*|Number\s+|-\s*)?3\b/iu;
const date=/\b(?:13(?:th)?\s+December|December\s+13(?:th)?)\b/iu;
const event=/\b(?:explosion|blast|blew up)\b/iu;
for(const [k,v] of dat){
 if(!v?.ok)continue;
 const bytes=fs.readFileSync(D+v.file);if(digest(bytes)!==v.sha256)throw Error('capture integrity mismatch');
 const w=new JSDOM(bytes.toString()).window;const doc=w.document;
 const roots=[...doc.querySelectorAll('p,meta[property="og:description"],meta[property="article:published_time"],meta[property="article:modified_time"],meta[itemprop=datePublished],meta[itemprop=dateModified], [itemprop=datePublished], [itemprop=dateModified]')];
 const ps=[...new Set(roots.map(x=>mk(x.content??x.getAttribute('datetime')??x.textContent)).filter(x=>x&&x.length<=3500))];
 const dates=ps.filter(t=>/^2026-12/u.test(t)||(/^(?:World )?(?:Monday|Tuesday|Wednesday|Thursday|Friday) \d{1,2}\/December\/2026/i.test(t)));
 const direct=ps.map((t,i)=>({i,t})).filter(x=>u.test(x.t)&&event.test(x.t)&&date.test(x.t)&&!/(?:1958|2010|2023|anniversary)/i.test(x.t));
 const relative=ps.map((t,i)=>({i,t})).filter(x=>u.test(x.t)&&event.test(x.t)&&/\bSunday\b/i.test(x.t));
 const place=ps.map((t,i)=>({i,t})).filter(x=>u.test(x.t)&&event.test(x.t));
 console.log(k,'dated',direct.map(x=>x.i),'relative',relative.map(x=>x.i),'site',place.map(x=>x.i),'clock',dates.slice(0,3));
 fs.writeFileSync(D+k+'.survey.json',JSON.stringify({captures:{...v},dates,ps,direct:direct.map(x=>x.i),relative:relative.map(x=>x.i),place:place.map(x=>x.i)},null,2));
 w.close();
}
