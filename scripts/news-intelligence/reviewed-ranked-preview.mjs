import {createHash} from 'node:crypto';
import {mkdir,readFile,realpath,stat,writeFile} from 'node:fs/promises';
import {basename,dirname,join,resolve} from 'node:path';
import {projectExactIncidentAttachments} from '../../src/services/newsIntelligence/exactIncidentAttachment.mjs';
import {projectInsightFreshness} from '../../src/services/newsIntelligence/insightFreshness.mjs';

const hex=/^[a-f0-9]{64}$/u;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const clock=t=>Number.isSafeInteger(t)&&t>0;
const detailName=/^detail-([a-f0-9]{64})\.json$/u;
const context=r=>({id:r.id,title:r.title,detail:r.detail,anchorUrl:r.anchorUrl,dayCount:r.dayCount,reportCount:r.reportCount,
 ...(r.imageUrl?{imageUrl:r.imageUrl}:{}),...(r.imageMedia?{imageMedia:r.imageMedia}:{}),coverageRole:'incident-history'});

// This is a private proof consumer, not an automatic verifier of submitted
// text. The CLI verifies the independently supplied reviewed receipt digest.
export function projectReviewedRankedPreview({pinned,rankLedger,proof,now=Date.now(),limit=10}){
 const {manifest:baseline,pool}=pinned;
 const time=proof?.observedReferenceMs;
 if(proof?.version!==1||proof.manifestSha256!==pinned.manifestSha256||
  !clock(time)||time<=baseline.referenceMs||time>now||
  !Array.isArray(proof.authority)||!proof.authority.length||proof.authority.length>32||
  !Array.isArray(proof.claims)||proof.claims.length>500||
  !Array.isArray(proof.materialUpdates)||proof.materialUpdates.length>100)throw Error('Reviewed proof is not bound to this pinned reader and prospective clock');
 for(const a of proof.authority){
  if(!clock(a?.verifiedAt)||a.verifiedAt<=baseline.referenceMs||a.verifiedAt>time||
   !Array.isArray(a.evidence)||!a.evidence.some(x=>x.kind==='official')||!a.evidence.some(x=>x.kind==='reporting')||
   a.evidence.some(e=>!hex.test(e.sourceVersion??'')||!clock(e.observedAt)||e.observedAt<=baseline.referenceMs||e.observedAt>a.verifiedAt))
   throw Error('Authority lacks prospective, versioned proof');
 }
 for(const c of proof.claims)if(!clock(c?.observedAt)||c.observedAt<=baseline.referenceMs||c.observedAt>time||!hex.test(c.sourceVersion??''))
  throw Error('Claim lacks prospective, versioned proof');
 const checked=projectExactIncidentAttachments({authority:proof.authority,claims:proof.claims,referenceMs:time});
 if(!checked.attachments.length)throw Error('Reviewed proof has no exact scoped attachments');
 const eventByUrl=new Map(checked.attachments.map(x=>[x.reportId,x.incidentId]));
 const originalKeys=new Set(pool.stories.map(r=>r.issueGroup||r.id));
 const covered=new Map();
 const ranked=pool.stories.map(r=>{
  const anchors=[...new Set([r.anchorUrl,...(r.rankAnchors??[]).map(a=>a.url)].filter(Boolean))];
  const event=eventByUrl.get(anchors[0]);
  if(!event||originalKeys.has(event)||!anchors.every(u=>eventByUrl.get(u)===event))return r;
  if(!covered.has(event))covered.set(event,[]);
  covered.get(event).push(r);
  return {...r,issueGroup:event,eventId:event,episodeId:event,episodeStatus:'source-supported'};
 });
 if(!covered.size)throw Error('Reviewed proof matched no fully witnessed briefing');
 const rankedByUrl=new Map(ranked.map(r=>[r.anchorUrl,r]));
 const verifiedUpdates=proof.materialUpdates.filter(u=>{
  if(!u||u.anchorUrl===u.updateUrl||!covered.has(u.eventId)||
   rankedByUrl.get(u.anchorUrl)?.episodeId!==u.eventId||rankedByUrl.get(u.updateUrl)?.episodeId!==u.eventId||
   !clock(u.firstReportedAt)||!clock(u.observedAt)||u.observedAt<=baseline.referenceMs||u.observedAt>time||
   !Array.isArray(u.evidenceVersions)||!u.evidenceVersions.length||u.evidenceVersions.some(x=>!hex.test(x)))return false;
  const claim=proof.claims.find(c=>c.reportId===u.updateUrl);
  return Boolean(claim&&claim.observedAt<=u.observedAt&&u.evidenceVersions.includes(claim.sourceVersion));
 });
 const eligible=projectInsightFreshness({ranked,rankLedger,referenceMs:time,verifiedUpdates,limit});
 const cards=eligible.stories.map(r=>{
  const matches=covered.get(r.episodeId);
  if(!matches)return r;
  // Related content is selected by checked identity, not by freshness or a
  // legacy overlap. Keep full history outside rank and authority decisions.
  return {...r,episodeStatus:'source-supported',
   alternateBriefings:matches.filter(s=>s.id!==r.id).map(context),
   reviewedCoverage:{briefings:matches.length,clock:'prospective-review'}};
 });
 return {manifest:{...baseline,candidatePool:undefined,stories:cards,reviewedRankedPreview:{version:1,observedAt:time,published:false}},
  audit:{pinnedManifestSha256:pinned.manifestSha256,observedAt:time,briefingsPreserved:pool.stories.length,
   attachmentCount:checked.attachments.length,matchedBriefings:[...covered.values()].reduce((n,a)=>n+a.length,0),
   cardIds:cards.map(r=>r.id),decisions:eligible.decisions,acceptedUpdates:verifiedUpdates.length,
   eventCounts:[...covered].map(([event,rows])=>({event,briefings:rows.length})),published:false}};
}

export async function writeReviewedRankedPreview({proofPath,proofDigest,destination,pinnedPath,pinned,rankLedger,blocked,limit}){
 if(!hex.test(proofDigest??''))throw Error('An independent reviewed proof digest is required');
 const input=await realpath(proofPath);
 const parent=await realpath(dirname(resolve(destination)));
 const target=join(parent,basename(resolve(destination)));
 const within=(p,q)=>p===q||p.startsWith(q+'/')||p.startsWith(q+'\\');
 for(const raw of blocked){
  const real=await realpath(raw).catch(e=>{if(e.code==='ENOENT')return resolve(raw);throw e;});
  if(within(input,real)||within(target,real)||within(real,target))throw Error('Reviewed proof and output must be separate from public and source paths');
 }
 if(within(input,target)||within(target,input))throw Error('Reviewed proof path overlaps preview output');
 if((await stat(input)).size>1_000_000)throw Error('Reviewed proof exceeds bounded replay size');
 const bytes=await readFile(input);if(bytes.length>1_000_000||sha(bytes)!==proofDigest)throw Error('Reviewed proof digest drift');
 const result=projectReviewedRankedPreview({pinned,rankLedger,proof:JSON.parse(bytes),limit});
 const children=result.manifest.stories.flatMap(s=>[s,...(s.alternateBriefings??[])]);
 const details=new Map();
 for(const row of children){
  const hash=row.detail?.match(detailName)?.[1];
  if(!hash)throw Error('Invalid reviewed detail reference');
  if(details.has(row.detail))continue;
  const f=await readFile(join(pinnedPath,row.detail));
  if(sha(f)!==hash)throw Error('Pinned detail digest drift');
  if(JSON.parse(f).id!==row.id)throw Error('Pinned detail identity drift');
  details.set(row.detail,f);
 }
 await mkdir(target); // Refuse reuse and existing symlinks.
 for(const [name,data] of details)await writeFile(join(target,name),data,{flag:'wx'});
 await writeFile(join(target,'manifest.json'),JSON.stringify(result.manifest),{flag:'wx'});
 return {...result.audit,proofDigest,detailFiles:details.size};
}
