// Real publisher requests, no intercepted responses. Run on networked CI host.
// Environment overrides permit narrower/wider measured sweeps.
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {acquireSectionsPublication} from '../cloudflare/freshness-relay/src/liveSections.mjs';
const env=process.env,wall=performance.now(),cpu=process.cpuUsage();
const data=await acquireSectionsPublication(env);
const used=process.cpuUsage(cpu);
const result={scope:'Node host real RSS; not deployed Worker CPU measurement',
 wallMs:performance.now()-wall,nodeCpuMs:(used.user+used.system)/1000,
 receipt:data.acquisitionReceipt,coverage:data.sourceCoverage,
 sourceClocks:data.sectionPublication};
await mkdir('artifacts/freshness-relay',{recursive:true});
await writeFile('artifacts/freshness-relay/real-rss-probe.json',JSON.stringify(result,null,2));
console.log('LIVE_RSS_PROBE '+JSON.stringify(result));
if(!data.acquisitionReceipt.successfulLanes)console.warn('No successful actual RSS responses; inspect provider and runtime evidence.');
