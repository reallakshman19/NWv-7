// Reuse the content-addressed reader contract for deployment and retention.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
export const previousManifestName='manifest.previous.json';
const detailName=/^detail-[a-f0-9]{64}\.json$/;
const poolName=/^candidates-[a-f0-9]{64}\.json$/;
export async function inspectReaderEdition(directory,name='manifest.json'){
 const files={},expected=new Map();
 const load=async file=>{
  const bytes=await readFile(join(directory,file));
  const digest=createHash('sha256').update(bytes).digest('hex');
  const suffix=/-([a-f0-9]{64})\.json$/.exec(file);
  if(suffix&&suffix[1]!==digest)throw Error('Content address mismatch: '+file);
  const data=JSON.parse(bytes.toString('utf8'));files[file]=digest;return data;
 };
 try{
  const manifest=await load(name);
  if(manifest.version!==1||!Number.isFinite(manifest.referenceMs)||manifest.referenceMs<=0||
     !Number.isFinite(manifest.rankedAt)||manifest.rankedAt<=0||manifest.rankedAt>manifest.referenceMs||
     !Array.isArray(manifest.stories)||(!manifest.stories.length&&manifest.editionIntegrity?.metrics?.eligible!==0))throw Error('Missing usable manifest stories or clock');
  function add(story){
   for(const row of [story,...(story.alternateBriefings||[])]){
    if(typeof row.id!=='string'||!detailName.test(row.detail))throw Error('Invalid story detail reference');
    if(expected.has(row.detail)&&expected.get(row.detail)!==row.id)throw Error('Conflicting story identities');
    expected.set(row.detail,row.id);
   }
  }
  manifest.stories.forEach(add);
  if(manifest.candidatePool){
   const file=manifest.candidatePool.file;
   if(!poolName.test(file))throw Error('Invalid candidate path');
   const pool=await load(file);
   if(pool.version!==1||pool.referenceMs!==manifest.referenceMs||pool.preferenceFingerprint!==manifest.preferenceFingerprint||
     pool.rankingPolicyVersion!==manifest.rankingPolicyVersion||!Array.isArray(pool.stories)||
     pool.stories.length!==manifest.candidatePool.count)throw Error('Candidate pool edition mismatch');
   pool.stories.forEach(add);
  }
  for(const [file,id] of expected){
   const data=await load(file);
   if(data.id!==id||!Array.isArray(data.days)||!data.days.length)throw Error('Story detail identity or content mismatch: '+file);
  }
  return {status:'available',manifest,files};
 }catch(error){return {status:'unavailable',files,error:error.message};}
}
// Rotate only a complete, distinct publication. An unreadable current edition
// never replaces a usable previous pointer. Unchanged warm runs do no rehash.
export async function preparePreviousEdition(directory,current,next,write){
 if(current&&JSON.stringify(current)===JSON.stringify(next))return {unchanged:true,keep:null};
 const existing=await inspectReaderEdition(directory,'manifest.json');
 const backup=await inspectReaderEdition(directory,previousManifestName);
 let retained=backup.status==='available'?backup:null;
 if(existing.status==='available'&&(!retained||existing.manifest.referenceMs>=retained.manifest.referenceMs)){
  await write(join(directory,previousManifestName),existing.manifest);
  retained=existing;
 }
 return {unchanged:false,keep:new Set(retained?Object.keys(retained.files).filter(file=>detailName.test(file)||poolName.test(file)):[])};
}

// Recover a complete pointer without changing any source clocks. Do not
// let an incomplete current manifest suppress a valid newer projection.
export async function recoverReaderEdition(directory,next,write){
 const current=await inspectReaderEdition(directory);
 const previous=await inspectReaderEdition(directory,previousManifestName);
 const complete=[current,previous].filter(e=>e.status==='available').sort((a,b)=>b.manifest.referenceMs-a.manifest.referenceMs);
 const best=complete[0];
 if(best&&((!next?.stories?.length&&next?.editionIntegrity?.metrics?.eligible!==0)||best.manifest.referenceMs>next.referenceMs)){
  if(best!==current)await write(join(directory,'manifest.json'),best.manifest);
  return {retained:true,referenceMs:best.manifest.referenceMs};
 }
 return {retained:false};
}
