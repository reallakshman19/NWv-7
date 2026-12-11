import {articleImageCandidates,mediaResponseRank} from '../features/home/articlePresentation.js';
import {cleanSourceText} from './insightEditorialBrief.js';
const key=value=>cleanSourceText(String(value||'')).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();

// Present complete source statements, not synthesized or truncated assertions.
export function conciseInsightBrief(event,projection,limit){
 const primary=projection.synthesis.primary,row=primary.source;
 if(!row)return {lead:[],highlights:[],contextOnly:false};
 const seen=new Set([key(event.headline)]),lead=[],highlights=[];
 const add=(text,source,kind,contextOnly=false)=>{
   if(!source?.url||!key(text)||seen.has(key(text)))return null;
   seen.add(key(text));return {text,source,kind,contextOnly};
 };
 if(!event.leadMatchesHeadline){const item=add(row.title,row,'Related report',true);if(item)lead.push(item);}
 for(const text of primary.sentences){if(lead.length>=limit)break;const item=add(text,row,'Reported finding',!event.leadMatchesHeadline);if(item)lead.push(item);}
 if(!lead.length)for(const text of primary.context){const item=add(text,row,'Related context',true);if(item)lead.push(item);if(lead.length>=limit)break;}
 for(const {kind,contribution} of projection.synthesis.angles){
   if(highlights.length>=limit)break;
   const item=add(contribution.text,contribution.row,kind);
   if(item)highlights.push({...item,modality:contribution.claim?.modality,polarity:contribution.claim?.polarity,candidate:contribution.claim?.basis==='role-action'});
 }
 return {lead,highlights,contextOnly:!event.leadMatchesHeadline||event.contextOnly};
}

// Reuse the common publisher media resolver, without borrowing unrelated imagery.
export function assignInsightMedia(rows,now=Date.now()){
 const seen=new Set(),assigned=new Map();
 for(const row of rows){
  if(!row?.id||row.hidden||!row.url||!row.publisher||assigned.has(row.id))continue;
  const urls=articleImageCandidates(row,now).filter(url=>mediaResponseRank(row,url,now)!==2&&!seen.has(url));
  if(!urls.length)continue;
  for(const url of urls)seen.add(url);
  assigned.set(row.id,{...row,source:row.publisher,link:row.url,imageUrl:urls[0],image:null,thumbnail:null,imageAlternatives:urls.slice(1)});
 }
 return assigned;
}
export function insightMediaVariant(row,placement,featured=false){
 if(!row)return 'text';
 if(placement==='timeline'||placement==='perspective')return placement;
 if(placement==='list')return featured?'lead':'thumb';
 return Number(row.imageWidth)>0&&Number(row.imageHeight)>Number(row.imageWidth)?'portrait':'feature';
}
