import {articleImageCandidates,mediaResponseRank,uncroppedPublisherImage} from '../features/home/articlePresentation.js';
import {cleanSourceText,editorialEvidenceFor} from './insightEditorialBrief.js';
import {assertionSentences,supportsEditorialClaim} from '../insight/src/cluster/sourceAssertion.js';
import {readerAngleEvidence} from './insightOverviewIntelligence.js';
import {withPublishedInsightMedia} from './insightPublishedMedia.js';
const key=value=>cleanSourceText(String(value||'')).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();

// Present complete source statements, not synthesized or truncated assertions.
export function conciseInsightBrief(event,projection,limit){
 const primary=projection.synthesis.primary,row=primary.source;
 if(!row)return {lead:[],highlights:[],contextOnly:false};
 const seen=new Set([key(event.headline)]),lead=[],highlights=[];
 const known=event.leadMatchesHeadline?editorialEvidenceFor(row).titleClaims.filter(c=>c.basis!=='role-action'):[];
 const remaining=()=>limit-lead.length-highlights.length;
 const add=(target,text,source,kind,contextOnly=false,claim=null)=>{
   if(remaining()<=0||!source?.url||!key(text)||seen.has(key(text)))return;
   // Claim equality is narrower than sentence equality. Do not hide a full
   // source sentence carrying additional quantities, reasons or qualifiers.
   const exactClaims=claim&&key(claim.scope)===key(text)?[claim]:editorialEvidenceFor(source).excerptClaims.filter(c=>c.basis!=='role-action'&&key(c.scope)===key(text));
   if(exactClaims.length&&exactClaims.every(c=>known.some(prior=>supportsEditorialClaim(prior,c))))return;
   known.push(...exactClaims);
   seen.add(key(text));
   const angleEvidence=readerAngleEvidence(source,text,claim);
   target.push({text,source,kind,angle:angleEvidence.label,angleEvidence,contextOnly,modality:claim?.modality??angleEvidence.modality,polarity:claim?.polarity??angleEvidence.polarity,candidate:angleEvidence.basis==='role-action'});
 };
 if(!event.leadMatchesHeadline)add(lead,row.title,row,'Related report',true);
 // One primary finding first, then a genuinely distinct attributed angle.
 const excerpt=cleanSourceText(row.excerpt??row.summary);
 const complete=(text,source=row)=>{
   const full=source===row?excerpt:cleanSourceText(source.excerpt??source.summary);
   const segments=assertionSentences(full),index=segments.findIndex(segment=>segment.includes(text));
   if(index<0)return text;
   let sentence=segments[index];
   const start=full.indexOf(sentence);
   for(let next=index+1;start>=0&&next<segments.length&&/\b(?:Mr|Mrs|Ms|Dr|Prof|St)\.$/u.test(sentence);next++){
     const end=full.indexOf(segments[next],start+sentence.length);
     if(end<0)break;
     sentence=full.slice(start,end+segments[next].length);
   }
   return sentence;
 };
 const direct=primary.sentences.map(text=>complete(text));
 for(const text of direct){if(lead.length)break;add(lead,text,row,'Reported finding',!event.leadMatchesHeadline);}
 if(!lead.length)for(const text of primary.context.map(text=>complete(text))){add(lead,text,row,'Related context',true);if(lead.length)break;}
 // A publisher excerpt is not an independently verified finding. Keep its
 // original wording and attribution even when strict extraction has no match.
 if(!lead.length&&event.leadMatchesHeadline)for(const sentence of assertionSentences(row.excerpt??row.summary)){
   add(lead,complete(sentence),row,'Publisher summary',true);if(lead.length)break;
 }
 for(const {kind,contribution} of projection.synthesis.angles){
   if(!remaining())break;
   // Headline-only variations belong in Sources, not in a compact reading
   // brief. Retain them unchanged in Perspectives and full evidence.
   if(contribution.claim?.field!=='excerpt'||contribution.claim.basis==='role-action')continue;
   add(highlights,complete(contribution.text,contribution.row),contribution.row,kind,false,contribution.claim);
 }
 for(const text of direct)add(lead,text,row,'Reported finding',!event.leadMatchesHeadline);
 for(const text of primary.context.map(text=>complete(text)))add(lead,text,row,'Related context',true);
 // The existing synthesis already removes covered claims; never relabel its
 // contextual excerpts as corroboration. Fill only remaining reader slots.
 for(const item of projection.synthesis.context||[]){
   for(const text of item.sentences||[]){
     const claim=editorialEvidenceFor(item.source).excerptClaims.find(c=>c.basis!=='role-action'&&key(c.scope)===key(text));
     if(claim)add(highlights,complete(text,item.source),item.source,'Other reporting',false,claim);
   }
   for(const text of item.context||[])add(highlights,complete(text,item.source),item.source,'Related context',true);
   if(!remaining())break;
 }
 return {lead,highlights,contextOnly:!event.leadMatchesHeadline||event.contextOnly};
}

// Reuse the common publisher media resolver, without borrowing unrelated imagery.
export function assignInsightMedia(rows,now=Date.now(),publishedMedia){
 const seen=new Set(),assigned=new Map();
 for(const input of rows){
  const row=withPublishedInsightMedia(input,publishedMedia,now);
  if(!row?.id||row.hidden||!row.url||!row.publisher||assigned.has(row.id))continue;
  const identity=url=>uncroppedPublisherImage(url)||url;
  const urls=articleImageCandidates(row,now).filter(url=>mediaResponseRank(row,url,now)!==2&&!seen.has(identity(url)));
  if(!urls.length)continue;
  for(const url of urls)seen.add(identity(url));
  assigned.set(row.id,{...row,source:row.imagePublisher||row.publisher,link:row.imageArticleUrl||row.url,imageUrl:urls[0],image:null,thumbnail:null,imageAlternatives:urls.slice(1)});
 }
 return assigned;
}
export function insightMediaVariant(row,placement,featured=false){
 if(!row)return 'text';
 if(placement==='timeline'||placement==='perspective')return placement;
 if(placement==='list')return featured?'lead':'thumb';
 return Number(row.imageWidth)>0&&Number(row.imageHeight)>Number(row.imageWidth)?'portrait':'feature';
}

 // A related photo is admitted only from an explicitly same occurrence with
 // matching title evidence. Its credit/link remain that of the photo supplier.
export function selectInsightHeroMedia(event,now,publishedMedia){
 const lead=event.leadMatchesHeadline?event.lead:null;
 if(!lead)return null;
 const primary=assignInsightMedia([lead],now,publishedMedia).get(lead.id);
 if(primary)return primary;
 if(!lead.occurrenceAnchorId)return null;
 const leadClaims=editorialEvidenceFor(lead).titleClaims;
 const candidates=event.reports.filter(row=>!row.hidden&&row.id!==lead.id&&row.occurrenceAnchorId===lead.occurrenceAnchorId&&
   (key(row.title)===key(lead.title)||editorialEvidenceFor(row).titleClaims.some(claim=>leadClaims.some(prior=>supportsEditorialClaim(prior,claim)))));
 const related=assignInsightMedia(candidates,now,publishedMedia);
 const photo=related.values().next().value;
 return photo?{...photo,imageRelatedCoverage:true}:null;
}
