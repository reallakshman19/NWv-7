import {isDeepStrictEqual} from 'node:util';
import {readFile} from 'node:fs/promises';
import {isSupportedBreakingSnapshot,breakingDelivery} from '../src/adapters/breakingSnapshotFetcher.js';
const root=new URL(process.env.NETLIFY_PUBLIC_URL);
if(root.protocol!=='https:'||root.username||root.password)throw new Error('NETLIFY_PUBLIC_URL must be HTTPS without credentials');
const expected=JSON.parse(await readFile('public/newsdata/breaking_latest.json','utf8'));
const expectedAttempt=Number(expected?.scan?.attemptedAt);
if(!Number.isFinite(expectedAttempt)||expectedAttempt<=0)throw new Error('Local breaking scan heartbeat unavailable');
const url=new URL('newsdata/breaking_latest.json',root.href.endsWith('/')?root.href:root.href+'/');
let last='not observed';
for(let attempt=0;attempt<6;attempt++){
  try{
    url.searchParams.set('t',String(Date.now()));
    const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const payload=await response.json();
    if(!isSupportedBreakingSnapshot(payload))throw new Error('Unsupported snapshot');
    const observed=Number(payload?.scan?.attemptedAt);
    if(!Number.isFinite(observed)||observed<expectedAttempt||observed>Date.now())throw new Error('Expected heartbeat not yet deployed');
    const scan=payload.scan;
    const countOK=Number.isInteger(scan.successfulFeeds)&&Number.isInteger(scan.expectedFeeds)&&scan.successfulFeeds>=0&&scan.expectedFeeds>0&&scan.successfulFeeds<=scan.expectedFeeds;
    if(!countOK||!['complete','partial','failed'].includes(scan.status)||typeof payload.contentHash!=='string'||!Array.isArray(payload.breaking))throw new Error('Deployed scan/content contract inconsistent');
    if(scan.status==='complete'&&scan.successfulFeeds!==scan.expectedFeeds||scan.status==='partial'&&(scan.successfulFeeds===0||scan.successfulFeeds===scan.expectedFeeds)||scan.status==='failed'&&scan.successfulFeeds!==0)throw new Error('Deployed acquisition counts contradict scan status');
    if(observed===expectedAttempt&&!isDeepStrictEqual(payload,expected))throw new Error('Expected epoch deployed with different content or metadata');
    const status=breakingDelivery(payload);
    console.log(JSON.stringify({publication:observed===expectedAttempt?'exact-content-verified':'newer-epoch-observed',expectedContentVerified:observed===expectedAttempt,attemptedAt:observed,producerState:status.state,eligibleItems:status.items.length}));
    if(!['current','healthy-empty'].includes(status.state))console.warn('::warning::Breaking snapshot deployed, producer state: '+status.state);
    process.exit(0);
  }catch(error){last=error.message;}
  if(attempt<5)await new Promise(resolve=>setTimeout(resolve,20000));
}
console.warn('::warning::Breaking publication not verified: '+last);
process.exitCode=1;
