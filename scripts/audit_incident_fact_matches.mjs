// Private source-scoped candidate diagnostic. No acquisition, output writes,
// case labels, publisher merge decisions, or ranking input.
import {readFile} from 'node:fs/promises';
import {compareIncidentReports} from './news-intelligence/multi-fact-incident-audit.mjs';

if(process.argv.length!==3)throw Error('usage: node scripts/audit_incident_fact_matches.mjs PRIVATE_SCOPE.json');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const {mentionPolicy:policy}=await read(new URL('../config/news_intelligence.json',import.meta.url));
const {authorityReports,reports,referenceMs}=await read(process.argv[2]);
if(!Array.isArray(authorityReports)||authorityReports.length>8||!Array.isArray(reports)||reports.length>450)
 throw Error('Expected bounded source records: 8 authority and 450 reports maximum');
const rows=reports.map(report=>({reportUrl:report.url,comparisons:authorityReports.map(authority=>({
 authorityUrl:authority.url,...compareIncidentReports(authority,report,{referenceMs,policy}),
}))}));
console.log(JSON.stringify({mode:'private-candidate-evidence-only',referenceMs,rows},null,2));
