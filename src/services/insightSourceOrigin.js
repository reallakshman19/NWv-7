import {canonicalPublisherFamily,explicitWireOrigin,isVerifiedPublisherFamily} from '../insight/src/pipeline/publisherIdentity.ts';
// Relay labels are evidence of the named outlet, never of independent reporting.
const agencies=new Map([['reuters','reuters'],['associated press','ap'],['ap news','ap'],['afp','afp'],['pti','pti'],['ani','ani']]);
export function sourceOriginEvidence(story){
 const family=canonicalPublisherFamily(story);
 const relay=family==='google_news'||story.sourceDistributionType==='aggregator';
 const explicit=explicitWireOrigin(story);
 if(explicit)return {agency:explicit,kind:relay?'relay-credit':'explicit-credit',relay};
 if(relay&&family==='google_news'){
  const suffix=/\s[-–—]\s(Reuters|Associated Press|AP News|AFP|PTI|ANI)$/i.exec(String(story.title||'').trim());
  const agency=suffix&&agencies.get(suffix[1].toLowerCase());
  if(agency)return {agency,kind:'relay-label',relay:true};
 }
 if(!relay&&isVerifiedPublisherFamily(story)&&story.sourceDistributionType==='wire'&&!/^(unknown(?:_.*)?|source|publisher|unattributed)$/.test(family))return {agency:family,kind:'agency-publisher',relay:false};
 return {agency:null,kind:'unattributed',relay};
}
