// Real publisher bytes through the actual relay handler, same XML used for
// the Node and WebCrypto parser comparison. No mocked network or source rows.
import {performance} from 'node:perf_hooks';
import {mkdir,writeFile} from 'node:fs/promises';
import {relay} from '../cloudflare/freshness-relay/src/index.mjs';
import {parseLiveFeedText,assembleLiveSections,readResponseTextWithLimit} from './sections-live/sectionsLiveAuthority.mjs';
import {parseBrowserLiveFeed,assembleBrowserLivePublication} from '../src/services/browserLiveFeed.js';
import assert from 'node:assert/strict';
const env={...process.env,LIVE_ACQUISITION_ENABLED:'true'},root='https://local-probe.invalid/live/';
const read=path=>relay(new Request(root+path),env);
const targets=String(env.LIVE_SCOPE||'').split(',').filter(Boolean);
const plan=await (await read(targets.length?'plan?'+new URLSearchParams({sections:targets.join(',')}):'plan')).json();
if(targets.length){assert.deepEqual(plan.requestedSections,targets);assert.ok(plan.lanes.every(lane=>targets.includes(lane.sectionKey)));}
if(!plan.lanes?.length)throw Error('No real publisher plan');
const now=Date.now(),wall=performance.now(),cpu=process.cpuUsage(),raw=[];let next=0;
await Promise.all(Array.from({length:plan.concurrency},async()=>{
 while(next<plan.lanes.length){
  const lane=plan.lanes[next++];let status=null,subrequests=null;try{
   const r=await read('feed/'+encodeURIComponent(lane.laneId)+(targets.length?'?'+new URLSearchParams({sections:targets.join(',')}):''));status=r.status;
   subrequests=r.headers.has('X-Feed-Subrequests')?Number(r.headers.get('X-Feed-Subrequests')):null;
   if(!r.ok)throw Error('HTTP '+r.status);
   const xml=await readResponseTextWithLimit(r,plan.maxBytes);
   raw.push({lane,xml,subrequests,status});
  }catch(error){raw.push({lane,error:error.message,subrequests,status});}
 }
}));
const usage=process.cpuUsage(cpu),streamWall=performance.now()-wall,results=[],native=[];
let syncMs=0,webMs=0,parity=0;
for(const row of raw){
 if(!row.xml){const failed={lane:row.lane,disposition:'HTTP_ERROR',items:[],httpStatus:row.status,errorCode:row.error,diagnostics:{}};native.push(failed);results.push(failed);continue;}
 let a,b;try{
  let t=performance.now();a=parseLiveFeedText(row.xml,row.lane,now);syncMs+=performance.now()-t;
  t=performance.now();b=await parseBrowserLiveFeed(row.xml,row.lane,now);webMs+=performance.now()-t;
 }catch(error){row.error=error.message;const failed={lane:row.lane,disposition:'PARSE_ERROR',items:[],httpStatus:row.status,errorCode:row.error,diagnostics:{}};native.push(failed);results.push(failed);continue;}
 assert.deepEqual(b,a,row.lane.laneId);parity++;
 const common={lane:row.lane,disposition:a.items.length?'OK':'EMPTY',httpStatus:row.status,errorCode:null,diagnostics:a.diagnostics};
 native.push({...common,items:a.items});results.push({...common,items:b.items});
}
const aggregate=assembleLiveSections(native,now),browser=await assembleBrowserLivePublication(results,now,plan.requestedSections||plan.sections);
assert.deepEqual(browser.sections,aggregate.sectionItems);assert.equal(browser.contentHash,aggregate.inputEvidenceDigest);
const result={scope:'real Node relay handler and shared WebCrypto parser; not deployed Worker CPU',selected:plan.lanes.length,requestedSections:plan.requestedSections||plan.sections,relayInvocations:plan.lanes.length+1,
 successful:results.filter(x=>x.disposition==='OK').length,parity,subrequests:raw.reduce((n,x)=>n+(x.subrequests||0),0),unknownSubrequestReceipts:raw.filter(x=>x.subrequests===null).length,
 streamWallMs:streamWall,nodeStreamCpuMs:(usage.user+usage.system)/1000,syncParseMs:syncMs,webCryptoParseMs:webMs,
 perLane:raw.map(({xml,...x})=>({...x,bytes:xml?Buffer.byteLength(xml):0})),coverage:browser.sourceCoverage};
await mkdir('artifacts/freshness-relay',{recursive:true});await writeFile('artifacts/freshness-relay/streaming-'+(targets.length?targets.join('-')+'-':'')+plan.lanes.length+'.json',JSON.stringify(result,null,2));
console.log('STREAM_RSS_PROBE '+JSON.stringify(result));if(!parity)console.warn('No eligible real source bytes for parser parity');
