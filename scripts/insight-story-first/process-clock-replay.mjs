// Actual report and rank ledger; controlled deletion/replay of existing rows,
// never invented headlines, occurrence dates or positive rank authority.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {reportMaterialProcess} from '../../src/services/newsIntelligence/materialProcessScope.mjs';
import {buildMaterialProcessIndex} from '../news-intelligence/material-process-index.mjs';
import {sourceOriginEvidence} from '../../src/services/insightSourceOrigin.js';
const [store,out]=process.argv.slice(2);
if(!store||!out)throw Error('Actual source ledger and receipt required');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const m=await read(join(store,'manifest.json')),audit=await read(join(store,'edition-integrity-audit.json')),
 feed=await read(join(store,'edition-feed-evidence.json')),p=await read('config/insight_ranked_briefing.json');
const reports=projectLedgerAt(await Promise.all(m.shards.map(s=>read(join(store,s)))),m.referenceMs,120);
const processPolicy=p.editionIntegrity.materialProcessPolicy,ranked=audit.decisions.map(x=>({anchorUrl:x.anchorUrl}));
const originOf=r=>{const o=sourceOriginEvidence(r);return {...o,key:o.agency?'agency:'+o.agency:r.sourceGroup?'publisher:'+r.sourceGroup:null};};
const args={reports,ranked,decisionAt:audit.decisionAt,processPolicy,originOf,nativeVersions:feed.verifiedVersions,updateHours:p.editionIntegrity.materialUpdateHours};
const actual=buildMaterialProcessIndex(args),checks=[];
function check(name,value){assert.ok(value,name);checks.push({name,passed:true});}
const typed=reports.flatMap(r=>{const s=reportMaterialProcess(r,processPolicy);return s?[{report:r,...s}]:[]});
const pair=typed.filter(x=>typed.some(b=>b.report.url!==x.report.url&&b.scope===x.scope&&b.stage===x.stage)).sort((a,b)=>a.report.publishedAt-b.report.publishedAt);
assert.ok(pair.length>=2,'Genuine repeat pair required');
const [first,second]=pair,earliest=actual.stageClocks.find(c=>c.scope===first.scope&&c.stage===first.stage);
check('same source process and stage, distinct report URLs',first.scope===second.scope&&first.stage===second.stage&&first.report.url!==second.report.url);
check('earliest actual reported stage is preserved',earliest?.url===first.report.url&&earliest.publishedAt===first.report.publishedAt);
const held=buildMaterialProcessIndex({...args,reports:reports.filter(r=>r.url!==first.report.url),priorStageClocks:actual.stageClocks});
check('withhold earliest real report: persisted clock does not renew',held.stageClocks.some(x=>x.url===earliest.url&&x.publishedAt===earliest.publishedAt));
const missing=buildMaterialProcessIndex({...args,reports:reports.filter(r=>pair.every(x=>x.report.url!==r.url)),priorStageClocks:actual.stageClocks});
check('withhold all reports of that stage: historical clock still retained',missing.stageClocks.some(x=>x.url===earliest.url));
const priorInvalid=buildMaterialProcessIndex({...args,reports:[],priorStageClocks:[{...earliest,firstObservedAt:args.decisionAt+1}]});
check('post-seal historical clock cannot be retained',priorInvalid.stageClocks.length===0);
check('distinct typed scopes remain independent',new Set(actual.stageClocks.map(x=>x.scope)).size>=2);
check('no ranked scoped source: no return authority',actual.metrics.rankedScoped===0&&actual.transitions.length===0);
await writeFile(out,JSON.stringify({scope:'Actual source records; controlled retention and clock interventions, no positive expired return or rank fabricated.',typed:typed.map(({report,...s})=>({...s,url:report.url,sourceGroup:report.sourceGroup,publishedAt:report.publishedAt,firstObservedAt:report.firstObservedAt})),actual,checks},null,2));
console.log(JSON.stringify({metrics:actual.metrics,checks:checks.length}));
