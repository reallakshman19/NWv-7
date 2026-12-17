import test from 'node:test';
import assert from 'node:assert/strict';
import {auditPrimaryIncidentReadiness as audit} from './primary-incident-readiness.mjs';

const date=Date.parse('2026-12-13T00:00:00Z'),h=3600000;
const site='Explosion at Northvale No. 3 Colliery on 13 December 2026';
const witness={sourceId:'release-1',url:'https://authority.example/releases/1',artifactSha256:'a'.repeat(64),publishedAt:date+24*h,observedAt:date+36*h,spans:[site.replace(/^Explosion/,'A blast')]};
const report={url:'https://news.example/story',publishedAt:date+25*h,firstObservedAt:date+26*h,issueGroup:'unchanged',
 title:'District mine update',statements:['A blast at Northvale No. 3 Colliery prompted efforts to assist workers']};
const args={receipts:[witness],reports:[report],referenceMs:date+48*h,policy:{nonPlaceWords:[]},approvedAuthorityOrigins:['https://authority.example']};
const result=(re={},rep={},extra={})=>audit({...args,receipts:[{...witness,...re}],reports:[{...report,...rep}],...extra});
test('exact facility and unit corroborates without changing groups',()=>{
 const value=result();
 assert.equal(value.rows[0].reason,'corroborated-unit');
 assert.equal(value.rows[0].group,'unchanged');
 assert.equal(value.mode,'shadow-readiness-only');
});
test('report title alone does not bind',()=>assert.equal(result({}, {title:site,statements:[]}).rows[0].reason,'no-report-specific-unit'));
test('report publication date is not a facility claim',()=>assert.equal(result({}, {statements:['A blast at Northvale Colliery']}).rows[0].reason,'no-report-specific-unit'));
test('different unit, geography or event type do not match',()=>{
 for(const statement of ['A blast at Northvale No. 8 Colliery','A blast at Rosevale No. 3 Colliery','A collapse at Northvale No. 3 Colliery'])
  assert.equal(result({}, {statements:[statement]}).rows[0].reason,'no-report-specific-unit');
});
test('conflicting dated report stays unbound',()=>assert.equal(result({}, {statements:[site.replace(/^Explosion/,'A blast').replace('13 December','14 December')]}).rows[0].reason,'conflicting-report-scope'));
test('mixed report does not bridge two facilities',()=>assert.equal(result({}, {statements:[...report.statements,'A fire at Rosevale No. 2 Colliery']}).rows[0].reason,'conflicting-report-scope'));
test('subsequent update does not backfill archive',()=>assert.equal(result({}, {}, {referenceMs:date+30*h}).authority.length,0));
test('neither publication nor observation may be future',()=>{
 for(const x of [{publishedAt:date+40*h},{observedAt:date+50*h}])assert.equal(result(x).authority.length,0);
});
test('authority lookalike fails exact origin and scheme',()=>{
 for(const url of ['https://authority.example.fake.net/x','http://authority.example/x','https://name@authority.example/x'])assert.equal(result({url}).authority.length,0);
});
test('ambiguous primary document holds',()=>assert.equal(result({spans:[...witness.spans,'A blast at Rosevale No. 2 Colliery on 13 December 2026']}).authority.length,0));
test('different dates at same facility never resolve by proximity alone',()=>{
 const second={...witness,sourceId:'release-2',spans:witness.spans.map(x=>x.replace('13 December','14 December'))};
 assert.equal(result({}, {}, {receipts:[witness,second]}).rows[0].reason,'ambiguous-occurrence');
});
test('duplicate receipts fail closed; no vote counting from repeated authority',()=>{
 assert.equal(result({}, {}, {receipts:[witness,witness]}).authority.length,0);
 const value=result({}, {}, {receipts:[witness,{...witness,sourceId:'release-2'}]});
 assert.equal(value.authority.length,1);
 assert.equal(value.authority[0].sources.length,2);
});
test('report after edition clock and missing evidence digest are rejected',()=>{
 assert.equal(result({}, {publishedAt:date+44*h}, {rankingMs:date+40*h}).rows[0].reason,'unverified-report');
 assert.equal(result({artifactSha256:'missing'}).authority.length,0);
});
test('new report source cannot be injected into an earlier ranked edition',()=>{
 assert.equal(result({}, {firstObservedAt:date+41*h}, {rankingMs:date+40*h}).rows[0].reason,'unverified-report');
});
