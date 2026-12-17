// Offline / shadow entry point. Never writes a deployed reader manifest.
import {readFile,writeFile} from 'node:fs/promises';
import {captureArticleWitnesses} from './article-witness-capture.mjs';
import {eligiblePublicationClocks,eligiblePastWeekdayCandidates} from '../../src/services/newsIntelligence/articleWitnesses.mjs';

const [input,output,...allowedHosts]=process.argv.slice(2);
if(!input||!output||allowedHosts.length===0){
 throw Error('Usage: node scripts/news-intelligence/capture-publication-clock-ledger.mjs archive-reports.json new-local-receipt.json allowed.host [...]');
}
const {reports,referenceMs}=JSON.parse(await readFile(input,'utf8'));
if(!Array.isArray(reports)||reports.length===0||!Number.isFinite(referenceMs)||referenceMs>Date.now()){
 throw Error('Input must contain a nonempty list of exact archived report versions and their edition referenceMs');
}
const config=JSON.parse(await readFile(new URL('../../config/news_intelligence.json',import.meta.url),'utf8'));
const asOfReports=reports.filter(r=>Number.isFinite(r.firstObservedAt)&&Number.isFinite(r.publishedAt)&&r.firstObservedAt<=referenceMs&&r.publishedAt<=referenceMs);
if(!asOfReports.length||new Set(asOfReports.map(r=>r.url)).size!==asOfReports.length)throw Error('Select exact report versions eligible at the given edition time');
const collected=await captureArticleWitnesses({reports:asOfReports,allowedHosts,policy:config.mentionPolicy});
const capturedAt=Date.now();
// Keep the clock sidecar minimal; no copied source spans or incident witnesses.
const ledger={version:collected.version,records:[],publicationClockRecords:collected.publicationClockRecords??[],relativeDateRecords:collected.relativeDateRecords??[]};
const summary={reports:asOfReports.length,editionReferenceMs:referenceMs,capturedAt,
 observedClocks:eligiblePublicationClocks(ledger,asOfReports,capturedAt).size,
 clocksAtEditionCutoff:eligiblePublicationClocks(ledger,asOfReports,referenceMs).size,
 inferredDatesAtCapture:eligiblePastWeekdayCandidates(ledger,asOfReports,capturedAt).size,
 inferredDatesAtEditionCutoff:eligiblePastWeekdayCandidates(ledger,asOfReports,referenceMs).size};
await writeFile(output,JSON.stringify({summary,ledger,diagnostics:collected.diagnostics},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(summary));
