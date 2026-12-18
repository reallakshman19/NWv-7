// An independently inspected real public release receipt can test the
// pure scope binder. It is not injected into an edition or ranked authority.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {projectLedgerAt} from '../../src/services/newsIntelligence/ledgerAt.mjs';
import {eligibleOfficialReportScopes} from '../../src/services/newsIntelligence/officialIncidentScopes.mjs';
const [store,receiptFile,out]=process.argv.slice(2);
if(!store||!receiptFile||!out)throw Error('Supply actual source store and manually inspected source receipt');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const m=await read(join(store,'manifest.json')),receipt=await read(receiptFile);
const reports=projectLedgerAt(await Promise.all(m.shards.map(s=>read(join(store,s)))),m.referenceMs,120);
const policy=(await read('config/news_intelligence.json')).mentionPolicy,sourcePolicy=(await read('config/insight_ranked_briefing.json')).editionIntegrity;
const args={reports,receipts:[receipt],referenceMs:receipt.observedAt,policy,sourcePolicy};
const baseline=eligibleOfficialReportScopes(args);assert.equal(baseline.size,1);
const [[url,scope]]=baseline;
let checks=[];
function verify(name,alter){const input=structuredClone(args);alter(input);assert.ok(!eligibleOfficialReportScopes(input).has(url));checks.push({name,rejected:true});}
verify('receipt observed after seal',a=>a.referenceMs=receipt.observedAt-1);
verify('publisher outside approved roster',a=>a.receipts[0].url=a.receipts[0].url.replace('www.pib.gov.in','invalid.example'));
verify('duplicate official release',a=>a.receipts.push(a.receipts[0]));
verify('release identity mismatch',a=>a.receipts[0].documentId+='0');
verify('wrong native month/day',a=>{const r=a.reports.find(r=>r.url===url);r.summary=r.summary.replace('December 13','December 14');});
verify('wrong native unit',a=>{const r=a.reports.find(r=>r.url===url);r.summary=r.summary.replace('Number 3','Number 9');});
verify('locality not independently corroborated',a=>{const r=a.reports.find(r=>r.url===url);r.summary=r.summary.replace('near Asansol','near Differentplace');});
verify('later explicit conflicting occurrence',a=>{const r=a.reports.find(r=>r.url===url);r.summary+=' Separate report. An explosion at the Differentplace No 9 mine on December 14 2026.';});
await writeFile(out,JSON.stringify({scope:'Analyst-inspected real release, not automated production receipt. Eight controlled interventions against real evidence.',matched:[{url,scope}],checks},null,2));
console.log(JSON.stringify({matched:baseline.size,checks:checks.length}));
