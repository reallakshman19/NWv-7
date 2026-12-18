import assert from 'node:assert/strict';
import test from 'node:test';
import {exactTimesOmanScope,parseOmanDisplayMinute} from './times-oman-incidence-diagnostic.mjs';

const url='https://timesofoman.com/article/9000-test-only';
const cutoff=Date.parse('2026-12-18T00:00:00Z'),observedAt=cutoff+2000;
const clock='Tuesday 15/December/2026 15:57 PM';
const first='Binfield: Workers remain trapped underground following a major explosion at a coal mine on Sunday.';
const second='Rescue teams have been working deep below ground of the Lamford No. 3 mine in the eastern city of Binfield.';
const direct='The explosion struck the Lamford No. 3 underground mine in the Norvale area near Binfield on Sunday evening.';
const contrast='Earlier, two workers were recovered, one on Sunday and one by Wednesday.';
const status='The number of recovered workers climbed to 5 on Thursday.';
const authority=[{verified:true,verifiedAt:cutoff+1000,facilityId:'coal-mine:binfield:lamford',unitId:'no-3',occurrenceDate:'2026-12-13',incidentType:'explosion'}];
function probe(ps,{canonical=url,og=canonical,display=clock,opts={}}={}){
 const html=`<link rel="canonical" href="${canonical}"><meta property="og:url" content="${og}"><main><section><span class="text-muted">${display}</span><article><div class="post-details">${ps.map(p=>`<p>${p}</p>`).join('')}</div></article></section></main>`;
 return exactTimesOmanScope({html,url,archivedUrl:url.replace('.com/','.com//'),archiveFeedAt:Date.parse('2026-12-15T11:57:30Z'),
  cutoff,observedAt,authority,...opts});
}
test('display clock accepts aligned publisher formatting, rejects contradictions',()=>{
 assert.equal(parseOmanDisplayMinute(clock).epochMs,Date.parse('2026-12-15T11:57:00Z'));
 for(const s of [clock.replace('Tuesday','Wednesday'),clock.replace('PM','AM'),clock.replace('December','Unknown'),clock.replace('15:57','25:57')])
  assert.equal(parseOmanDisplayMinute(s),null);
});
test('adjacent incident and its sole rescue scope corroborate the exact scope only',()=>{
 const x=probe([first,second]);
 assert.equal(x.status,'prospective-scope-corroborated');assert.equal(x.candidates[0].occurrenceDate,'2026-12-13');
 assert.equal(x.independentAuthorityVotes,0);assert.equal(x.canAffectRanking,false);assert.equal(x.historicalRevisionVerified,false);
});
test('recovery Sunday and Thursday status are not incident dates',()=>{
 const x=probe([contrast,status]);
 assert.equal(x.status,'no-dated-incident-scope');assert.equal(x.candidates.length,0);
 assert.equal(x.recoveryMentions[0].promotedToIncidentDate,false);
 assert.equal(x.statusMentions[0].promotedToIncidentDate,false);
});
test('a distinct date attached to blast survives beside recovery and status',()=>{
 const x=probe([contrast,status,direct.replace('Sunday','Monday')],{opts:{authority:authority.map(a=>({...a,occurrenceDate:'2026-12-14'}))}});
 assert.equal(x.status,'prospective-scope-corroborated');
 assert.equal(x.candidates[0].occurrenceDate,'2026-12-14');
 assert.equal(x.recoveryMentions[0].weekday,'Sunday');
});
test('same Sunday in a recovery update is not sufficient after true blast clause removed',()=>{
 const x=probe([contrast,status,direct]);assert.equal(x.candidates.length,1);
 assert.equal(probe([contrast,status]).candidates.length,0);
});
test('different facility or unit is not rescued by the same weekday',()=>{
 for(const v of ['Ashfield No. 3','Lamford No. 4'])assert.equal(probe([first,second.replace('Lamford No. 3',v)]).status,'incident-scope-without-unique-authority');
});
test('wrong canonical article, foreign publisher and mismatched display minute abstain',()=>{
 assert.equal(probe([direct],{canonical:url.replace('9000','9001')}).status,'conflicting-publisher-item');
 assert.equal(probe([direct],{og:'https://example.test/article/9000-test-only'}).status,'conflicting-publisher-item');
 assert.equal(probe([direct],{display:clock.replace('15:57','15:58')}).status,'display-minute-does-not-match');
});
test('non-adjacent or conflicting links across incident mentions are not combined',()=>{
 assert.equal(probe([first,'An unrelated paragraph.',second]).candidates.length,0);
 assert.equal(probe([first,second,direct.replace('Sunday','Monday')]).status,'competing-incident-scopes');
});
test('denial and hypothetical clauses provide no date',()=>{
 for(const p of [direct.replace('struck','never struck'),'If '+direct,first.replace('following','not following')])
  assert.equal(probe([p,second]).candidates.length,0);
});
test('future intake and unrelated incident authority cannot prove an original version',()=>{
 assert.equal(probe([direct],{opts:{observedAt:cutoff}}).status,'invalid-observation-window');
 assert.equal(probe([direct],{opts:{authority:authority.map(a=>({...a,verifiedAt:observedAt+1}))}}).status,'incident-scope-without-unique-authority');
});
