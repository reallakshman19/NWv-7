// Actual archived source observations and immutable producer bytes. Altered
// copies below are explicitly controlled negative challenges, not new reports.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {extractMaterialProcess,reportMaterialProcess,allowedProcessTransition} from '../../src/services/newsIntelligence/materialProcessScope.mjs';
import {readPublishedSnapshot} from '../../src/utils/publishedSnapshotFetch.js';
const [store,reader,out]=process.argv.slice(2);
if(!store||!reader||!out)throw Error('Supply actual producer store, reader and receipt');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const manifest=await read(join(store,'manifest.json'));
const rows=projectLedgerAt(await Promise.all(manifest.shards.map(s=>read(join(store,s)))),manifest.referenceMs,120);
const policy=(await read('config/insight_ranked_briefing.json')).editionIntegrity.materialProcessPolicy;
const observed=rows.flatMap(r=>{const p=reportMaterialProcess(r,policy);return p?[{url:r.url,title:r.title,sourceGroup:r.sourceGroup,...p}]:[];});
const project=observed.filter(r=>r.family==='named-infrastructure'&&r.scope.includes('namo shakti expressway'));
const fiscal=observed.find(r=>r.family==='fiscal-budget'&&r.scope.includes('senegal'));
assert.ok(project.length>=2&&new Set(project.map(r=>r.sourceGroup)).size>=2&&fiscal);
assert.equal(new Set(project.map(r=>r.scope)).size,1);
assert.equal(new Set(project.map(r=>r.stage)).size,1);
assert.equal(allowedProcessTransition(project[0],project[1]),false);
const original=project[0].span,edited=original.replace(/approves/iu,'inaugurates');
const p=extractMaterialProcess(edited,policy);
assert.ok(p&&allowedProcessTransition(project[0],p));
const controls=[];
function check(name,result){assert.ok(result,name);controls.push({name,passed:true});}
check('same-stage actual independent publisher coverage is not renewal',!allowedProcessTransition(project[0],project[1]));
check('changed project name',!allowedProcessTransition(project[0],extractMaterialProcess(edited.replace(/Namo Shakti/iu,'Other Named'),policy)));
check('different jurisdiction',!allowedProcessTransition(project[0],extractMaterialProcess(edited.replace(/Gujarat/iu,'Haryana'),policy)));
check('prospective milestone',!extractMaterialProcess(edited.replace(/inaugurates/iu,'will inaugurate'),policy));
check('quantity-only repeat',!allowedProcessTransition(project[0],extractMaterialProcess(original.replace(/\d[\d,.]*/u,'999'),policy)));
check('competing scopes',!extractMaterialProcess(edited+'; another project',policy));
check('non-government fiscal object',!extractMaterialProcess(fiscal.span.replace(/Senegal/iu,'ExampleCorp'),policy));
check('milestone without explicit jurisdiction',!extractMaterialProcess(edited.replace(/Gujarat/iu,'Local authority'),policy));
const m=await read(join(reader,'manifest.json')),fileNames=[m.candidatePool.file,m.stories[0].detail];
const byteChecks=[];
const sha=b=>createHash('sha256').update(b).digest('hex');
for(const file of fileNames){
 const bytes=await readFile(join(reader,file)),expected=file.match(/([0-9a-f]{64})\.json$/u)[1];
 assert.equal(sha(bytes),expected);
 const checkBytes=async(name,body,status=200,limit=2000000,digest=expected,passes=false)=>{
  const response=new Response(body,{status});
  if(passes)assert.ok(await readPublishedSnapshot(response,limit,{expectedSha256:digest}));
  else await assert.rejects(readPublishedSnapshot(response,limit,{expectedSha256:digest}));
  byteChecks.push({file,name,passed:true});
 };
 await checkBytes('exact producer bytes',bytes,200,2000000,expected,true);
 await checkBytes('whitespace-only tamper',Buffer.concat([bytes,Buffer.from(' ')]));
 await checkBytes('truncated bytes',bytes.subarray(0,-10));
 await checkBytes('BOM tamper',Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),bytes]));
 await checkBytes('wrong digest with correct bytes',bytes,200,2000000,'0'.repeat(64));
 await checkBytes('size limit',bytes,200,bytes.length-1);
 await checkBytes('transport HTTP error',bytes,404);
 await checkBytes('same valid JSON different bytes',Buffer.from(JSON.stringify(JSON.parse(bytes),null,2)));
}
const material=await read(join(store,'edition-material-events.json'));
await writeFile(out,JSON.stringify({scope:'Actual reported fiscal and infrastructure observations; no genuine later stage witnessed. Changed text is a controlled challenge only; immutable-byte tests use exact produced files.',observed,controls,byteChecks,materialCertificates:material.entries.length},null,2));
console.log(JSON.stringify({observations:observed.length,processChecks:controls.length,byteChecks:byteChecks.length,materialCertificates:material.entries.length}));
