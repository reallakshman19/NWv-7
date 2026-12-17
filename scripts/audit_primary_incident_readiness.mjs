// Offline read-only diagnostic; no feeds are fetched, no files are written,
// and the output is not a ledger accepted by the publisher.
import {readFile} from 'node:fs/promises';
import {auditPrimaryIncidentReadiness} from './news-intelligence/primary-incident-readiness.mjs';
const [input]=process.argv.slice(2);
if(!input||process.argv.length!==3)
 throw new Error('usage: node scripts/audit_primary_incident_readiness.mjs PRIVATE_AUDIT_INPUT.json');
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const {mentionPolicy:policy}=await read(new URL('../config/news_intelligence.json',import.meta.url));
console.log(JSON.stringify(auditPrimaryIncidentReadiness({...await read(input),policy}),null,2));
