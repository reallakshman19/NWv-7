// Private source-input lane. The Python collector parser re-extracts the
// complete bounded feed entry from exact raw bytes before any authority.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const exec=promisify(execFile);
const script=fileURLToPath(new URL('../insight_feed_evidence.py',import.meta.url));
export const nativeEntryDigest=r=>createHash('sha256').update(JSON.stringify([
 r.feedUrl,r.resolvedUrl,r.feedSha256,r.observedAt,r.feedPosition,r.url,r.sourceGroup,r.title,r.summary,r.publishedAt,r.text,r.field,r.incidentCandidate
])).digest('hex');
export const nativeLinkDigest=r=>createHash('sha256').update(JSON.stringify([
 r.feedUrl,r.feedPosition,r.feedSha256,r.observedAt,r.url,r.links
])).digest('hex');
export async function verifyNativeFeedBatch(path,sourceReferenceMs,feedConfig){
 try{
  // Existing collector maximum one megabyte per configured endpoint,
  // base64 overhead and bounded extracted records; no network or new fetch.
  const endpoints=new Set(Object.values(feedConfig.slots??{}).flat().map(f=>f.url));
  const maxBytes=endpoints.size*2_000_000;
  if((await stat(path)).size>maxBytes)throw Error('Native feed custody exceeds configured endpoint bound');
  const {stdout}=await exec(process.env.INSIGHT_FEED_CUSTODY_PYTHON??'python3',[script,path],{maxBuffer:maxBytes,timeout:60_000});
  const result=JSON.parse(stdout);
  if(result.sourceReferenceMs!==sourceReferenceMs)throw Error('Native source reference mismatch');
  return {...result,version:2,sourceReferenceMs,records:result.records.map(r=>({...r,custodyVersion:2,entryDigest:nativeEntryDigest(r)})),linkedSources:(result.linkedSources??[]).map(r=>({...r,linkDigest:nativeLinkDigest(r)}))};
 }catch(error){return {version:2,sourceReferenceMs,records:[],decisions:[],metrics:{sourceBodies:0,verified:0,rejected:0},warning:String(error.message).slice(0,500)};}
}
