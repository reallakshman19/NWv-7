import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const {prepareProspectivePibMineIntake:prepare}=await import(pathToFileURL(path.resolve('scripts/news-intelligence/replay-pib-mine-reference.mjs')));
const {projectOfficialIntakePreview:project}=await import(pathToFileURL(path.resolve('scripts/news-intelligence/project-official-intake-preview.mjs')));
if(!process.argv[2])throw Error('Provide the local capture directory');
const d=fs.realpathSync(process.argv[2]);
const referenceMs=Date.now();
const grouped=JSON.parse(fs.readFileSync(path.join(d,'captures.json'),'utf8'));
const capture=row=>{
 if(!/^(official|reporter|followup|derivative)-\d{1,2}\.html$/u.test(row.file??''))throw Error('Invalid capture filename');
 const full=path.join(d,row.file);
 if(fs.realpathSync(full)!==full||fs.statSync(full).size>1_500_000)throw Error('Reject linked or oversized capture');
 const bytes=fs.readFileSync(full);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),row.pageSha256);
 return {...row,html:bytes.toString()};
};
const fit=Object.fromEntries(Object.entries(grouped).map(([k,rows])=>[k,rows.filter(r=>r.ok).map(capture)]));
const {official,reporter,followup,derivative}=fit;
const trace=[], accepted=[];
for(const issuer of official){
 const other=official.find(o=>o.url!==issuer.url);
 if(!other||!derivative.length)continue;
 for(const analyst of reporter){
  // Evaluate top wire results in result order. Stop on the first verified
  // match for the same reporter; all reporter candidates remain visible.
  for(const later of followup){
   const roles={official:issuer,other,analyst,later,early:derivative[0]};
   const data=prepare({...roles,referenceMs});const rendered=project({authority:data.authority,claims:data.claims,referenceMs});
   const proof=data.results.sourceEvidence;
   const row={official:issuer.resultRank,reporting:analyst.resultRank,followup:later.resultRank,officialParsed:Boolean(proof.official),independentlyScoped:!!proof.independentReporting,followupScoped:!!proof.later,cards:rendered.cards.length};
   trace.push(row);
   if(rendered.cards.length)accepted.push({roles,row,scope:rendered.cards[0].occurrenceKey});
   if(rendered.cards.length||!row.officialParsed||!row.independentlyScoped)break;
  }
  if(!trace.at(-1)?.officialParsed)break;
 }
}
const safeScopes=[...new Set(accepted.map(x=>x.scope))];
const winner=safeScopes.length===1?accepted[0]:null;
if(winner){
 const captures=Object.fromEntries(Object.entries(winner.roles).map(([role,{url,file,observedAt,pageSha256}])=>[role,{url,file,observedAt,pageSha256}]));
 fs.writeFileSync(path.join(d,'manifest.json'),JSON.stringify({adapter:'pib-mine',referenceMs,captures},null,2));
}
const receipt={retrievalCandidates:Object.fromEntries(Object.entries(grouped).map(([k,v])=>[k,v.length])),
 fetchedCandidates:Object.fromEntries(Object.entries(fit).map(([k,v])=>[k,v.length])),referenceMs,
 examined:trace,verifiedScopeCount:safeScopes.length,winner:winner?.row??null};
fs.writeFileSync(path.join(d,'selection-receipt.json'),JSON.stringify(receipt,null,2));
console.log(receipt);
if(!winner)process.exitCode=1;
