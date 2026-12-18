import test from 'node:test';
import assert from 'node:assert/strict';
import {auditExactOccurrenceAttachments} from './insight-exact-occurrence-shadow.mjs';

const h=3600000,t=Date.UTC(2026,11,14),referenceMs=t+100*h;
const headline='Relief and rescue update';
const story=(id,age,summary)=>({url:'https://news.example/'+id, title:headline,publishedAt:t+age*h,
 firstObservedAt:t+age*h+10,summary,contentHash:id});
const anchor=story('source-a',0,'An explosion occurred at Silvergate No. 3 Colliery in Meadowbrook on 13 December 2026.');
const witness=story('source-b',1,'A blast occurred at Silvergate No. 3 Colliery in Meadowbrook on 13 December 2026.');
const update=story('followup',77,'Rescue resumed after an explosion at Silvergate No. 3 Colliery in Meadowbrook on 13 December 2026.');
const wrong=story('other-site',79,'Rescue resumed after an explosion at Silvergate No. 3 Colliery in Riverside on 13 December 2026.');
const base=[anchor,witness,update,wrong];
const registry={active:[{id:'verified-incident-a',anchorUrls:[anchor.url,witness.url],verifiedAnchorUrls:[anchor.url,witness.url]}]};
const originEvidence=r=>({kind:'explicit-credit',agency:r.url===witness.url?'agency-two':'agency-one',relay:false});
function run(override={}){
 return auditExactOccurrenceAttachments({registry,reports:base,trackedUrls:[update.url,wrong.url],referenceMs,
  policy:{nonPlaceWords:[]},originEvidence,...override});
}
test('archived exact same-origin update 77h later attaches to independently seeded occurrence',()=>{
 const x=run();
 assert.equal(x.qualifiedAuthorities,1);
 assert.equal(x.attachments.length,1);
 assert.equal(x.attachments[0].reportId,update.url);
 assert.equal(x.attachments[0].role,'response');
 assert.equal(x.attachments[0].authorityVote,false);
 assert.equal(x.attachments[0].mayBridge,false);
 assert.equal(x.decisions.find(r=>r.reportId===wrong.url)?.reason,'unknown-occurrence-key');
});
test('two credited copies, unknown origin and a relay do not establish independence',()=>{
 for(const o of [()=>({kind:'explicit-credit',agency:'same',relay:false}),()=>({kind:'unattributed',agency:null}),
  r=>({...originEvidence(r),relay:r.url===witness.url})])assert.equal(run({originEvidence:o}).qualifiedAuthorities,0);
 const copy={...witness,summary:anchor.summary};
 assert.equal(run({reports:[anchor,copy,update,wrong]}).qualifiedAuthorities,0);
});
test('an unobserved version or a claimed city without dated site binding is withheld',()=>{
 const future={...update,firstObservedAt:referenceMs+1};
 assert.equal(run({reports:[anchor,witness,future,wrong]}).scopeDecisions.find(r=>r.reportId===update.url).reason,'no-as-of-version');
 const missing={...update,summary:'Rescue resumed after an explosion at Silvergate No. 3 Colliery on 13 December 2026.'};
 const x=run({reports:[anchor,witness,missing,wrong]});
 assert.equal(x.scopeDecisions.find(r=>r.reportId===update.url).reason,'no-unique-source-locality');
 assert.equal(x.attachments.length,0);
});
