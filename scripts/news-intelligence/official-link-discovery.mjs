// A visible link in accepted publisher-native bytes is only a discovery
// reference, never an official witness. Fetch through existing robots/route
// adapter and independently verify the document before it can bind a scope.
import {publicPublisherUrl} from './publisher-route.mjs';
import {nativeLinkDigest} from './feed-byte-custody.mjs';
export function discoverOfficialSourceLinks({batch,verifiedVersions,policy,rankedUrls=[]}){
 const hosts=new Set(policy.officialReleaseHosts??[]),ranked=new Set(rankedUrls);
 const tuple=r=>JSON.stringify([r.feedUrl,r.feedSha256,r.feedPosition,r.observedAt,r.url]);
 const verified=new Map((batch?.records??[]).map(r=>[tuple(r),r]));
 const proofs=new Map((verifiedVersions??[]).map(r=>[r.entryDigest,r]));
 const byDocument=new Map();
 for(const row of batch?.linkedSources??[]){
  const native=verified.get(tuple(row)),proof=proofs.get(native?.entryDigest);
  if(!native||!proof||row.linkDigest!==nativeLinkDigest(row))continue;
  for(const href of row.links??[]){
   const u=publicPublisherUrl(href,hosts),id=u?.searchParams.get('PRID');
   if(!u||!/^\/PressRelease(?:Iframe)?Page\.aspx$/iu.test(u.pathname)||!/^\d+$/u.test(id??''))continue;
   const key='pib:'+id,reference={documentId:key,url:u.href,reportUrl:proof.url,entryDigest:proof.entryDigest,feedSha256:proof.feedSha256,linkDigest:row.linkDigest,
    observedAt:proof.observedAt,ranked:ranked.has(proof.url)};
   const old=byDocument.get(key);
   if(!old||reference.ranked&&!old.ranked||reference.ranked===old.ranked&&reference.observedAt<old.observedAt)byDocument.set(key,reference);
  }
 }
 return [...byDocument.values()].sort((a,b)=>Number(b.ranked)-Number(a.ranked)||a.observedAt-b.observedAt||a.documentId.localeCompare(b.documentId)).slice(0,policy.officialReleaseCaptureLimit);
}
