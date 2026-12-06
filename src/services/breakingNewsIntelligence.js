// Same policy as the scheduled Python producer. Article identity and publisher
// identity remain owned by the existing general-news services.
import policy from '../../config/breaking_policy.json' with { type: 'json' };
import { newsIdentityConflict, newsUrl } from './newsStoryIdentity.js';
import { getStorySourceFamily } from './topStories/topStoriesSourceIdentity.js';

export const BREAKING_POLICY=Object.freeze(policy);
const H=3600000;
const stopwords=new Set(policy.stopwords);
const regex=(s,flags='iu')=>new RegExp(s,flags);
const retrospective=regex(policy.nonEventContext), nonEventHeadline=regex(policy.nonEventHeadline), entertainment=regex(policy.entertainmentGuard);
const wire=regex(policy.wireCredit.replace('(?P<wire>','(?<wire>'));
const fatal=regex(policy.fatalAction);
const str=v=>String(v??'');
const lower=v=>str(v).trim().toLowerCase();
const normalize=v=>lower(v).replace(/[^\p{L}\p{N}_\s]/gu,' ').replace(/\s+/gu,' ').trim();
const words=v=>normalize(v).split(' ').filter(w=>w.length>2&&!stopwords.has(w));
const text=row=>str(row?.title||row?.headline)+' '+str(row?.summary||row?.description);
const escape=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
const lexicon=policy.severityTerms.map(term=>{
  const word=term.trim(), suffix=['casualt','evacuat','assassinat'].includes(word)?'\\w*':'(?:s|es|ed|ing)?';
  return [word,regex('\\b'+escape(word)+suffix+'\\b'),policy.contextualTerms[word]?regex(policy.contextualTerms[word]):null];
});
export function publicationTime(value){
  if(typeof value==='boolean'||value==null||value==='')return 0;
  const n=Number(value);
  if(Number.isFinite(n)&&n>0)return n<10000000000?n*1000:n;
  return typeof value==='string'&&!/^\s*\d*\s*$/.test(value)?Date.parse(value)||0:0;
}
export function freshPublication(row,now){
  const confidence=lower(row?.timestampConfidence||row?.publishedAtConfidence);
  const provenance=lower(row?.publishedAtSource||row?.timestampSource).replace(/-/g,'_');
  const stamp=publicationTime(row?.publishedAt);
  if(policy.lowConfidence.includes(confidence)||policy.invalidProvenance.includes(provenance))return false;
  return stamp>0&&stamp<=now&&now-stamp<=policy.maxAgeMs;
}
export function breakingSeverityHits(value){
  const low=lower(value).replace(regex(policy.figurativeConflict,'giu'),' ');
  return lexicon.filter(([,term,context])=>term.test(low)&&(!context||context.test(low))).map(([word])=>word);
}
export function explicitWireOrigin(row={}){
  const explicit=lower(row.sourceOrigin||row.wireService);
  const author=lower(row.author || row.byline || row.wireOrigin || row.originalPublisher || row.storySignals?.wireOrigin);
  // Explicit wire attribution is evidence of one reporting origin, not an
  // additional publisher. Unknown attribution must not bypass domain checks.
  if(policy.wireNames[explicit])return policy.wireNames[explicit];
  if(Object.values(policy.wireNames).includes(explicit))return explicit;
  if(policy.wireNames[author])return policy.wireNames[author];
  const credit=regex(policy.wireByline).exec(author)?.[1] || regex(policy.wireSummaryPrefix).exec(str(row.summary||row.description))?.[1] || wire.exec(text(row))?.groups?.wire;
  return credit?policy.wireNames[lower(credit)]||'':'';
}
export function reportingOrigin(row={}){
  const origin=explicitWireOrigin(row);
  if(origin)return origin;
  if(regex(policy.unattributedWire).test(str(row.summary||row.description))||row.sourceDistributionType==='aggregator')return '';
  const rawFamily=getStorySourceFamily(row),family=policy.publisherAliases[rawFamily]||rawFamily;
  return /^(?:unknown(?:_.*)?|source|publisher|google_news|unattributed)$/.test(family)?'':family;
}
export function independentReportingOrigins(rows=[]){
  const origins=new Set(),copies=new Set(),urls=new Set();
  for(const row of rows){
    const url=newsUrl(row),copy=normalize(row?.summary||row?.description);
    if(url&&urls.has(url))continue;
    if(copy.split(' ').length>=12&&copies.has(copy))continue;
    if(url)urls.add(url);
    if(copy.split(' ').length>=12)copies.add(copy);
    const origin=reportingOrigin(row);if(origin)origins.add(origin);
  }
  return [...origins].sort();
}
const intersection=(a,b)=>[...a].filter(x=>b.has(x));
const excluded=new Set(policy.anchorExclusions),generic=new Set(policy.genericEventTokens);
const incident=regex(policy.namedIncidentAction);
const nameSkeleton=name=>name.split(' ').map(word=>word.replace(/[aeiou]/g,'')).filter(word=>word.length>=2).join(' ');
function sharesNamedFatalEvent(a,b,common){
 const namesA=new Set([...a.names].map(nameSkeleton).filter(x=>x.includes(' ')));
 const namesB=new Set([...b.names].map(nameSkeleton).filter(x=>x.includes(' ')));
 return intersection(namesA,namesB).length>0&&common.filter(x=>!generic.has(x)).length>=3&&fatal.test(a.body)&&fatal.test(b.body);
}
function features(row){
  const body=text(row);
  return {row,stamp:publicationTime(row?.publishedAt),title:normalize(row?.title||row?.headline),tokens:new Set(words(row?.title||row?.headline).map(w=>policy.eventAliases[w]||w)),
    names:new Set((body.match(/\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b/g)||[]).map(lower).filter(x=>!excluded.has(x))),body};
}
function matches(a,b){
  const span=Math.abs(a.stamp-b.stamp);
  if(span>policy.namedFatalMaxAgeMs||newsIdentityConflict(a.row,b.row))return false;
  for(const k of ['eventDate','eventStartAt','city'])if(a.row[k]&&b.row[k]&&a.row[k]!==b.row[k])return false;
  const common=intersection(a.tokens,b.tokens);
  if(sharesNamedFatalEvent(a,b,common))return true;
  if(span>policy.velocityWindowMs)return false;
  if(common.length>=policy.minSharedTokens&&common.length/Math.max(1,a.tokens.size+b.tokens.size-common.length)>=policy.minSimilarity)return true;
  const names=intersection(a.names,b.names),specific=common.filter(x=>!generic.has(x)).length;
  return names.length>0&&((specific>=2&&fatal.test(a.body)&&fatal.test(b.body))||(specific>=4&&incident.test(a.body)&&incident.test(b.body)));
}
export function sameBreakingEvent(a,b){return matches(features(a),features(b));}
const empty=()=>({isBreaking:false,breakingScore:0,breakingReasons:[],sourceCount:0,allSources:[],multiplier:1});
export function evaluateBreakingRows(rows=[],now=Date.now()){
  const ordered=rows.filter(row=>row&&freshPublication(row,now)).map(features).sort((a,b)=>b.stamp-a.stamp||(a.title<b.title?-1:a.title>b.title?1:0)||lower(a.row.sourceGroup).localeCompare(lower(b.row.sourceGroup)));
  const clusters=[],byRow=new Map(rows.map(row=>[row,empty()]));
  for(const feature of ordered){
    // Newest-first complete link; stop comparing inactive time windows.
    const cluster=clusters.find(group=>group[0].stamp-feature.stamp<=policy.namedFatalMaxAgeMs&&group.every(other=>matches(other,feature)));
    if(cluster)cluster.push(feature);else clusters.push([feature]);
  }
  const items=[];
  for(const group of clusters){
    const rep=group[0],origins=independentReportingOrigins(group.map(x=>x.row));
    const reasons=[];let score=0;
    if(!retrospective.test(rep.body)&&!nonEventHeadline.test(str(rep.row?.title||rep.row?.headline))&&!entertainment.test(rep.body)){
      if(origins.length>=policy.minSources&&rep.stamp-group.at(-1).stamp<=policy.velocityWindowMs){reasons.push('multi_source_velocity');score+=Math.min(origins.length,5);}
      const hits=breakingSeverityHits(rep.body);
      if(hits.length){reasons.push('severity_lexicon');score+=Math.min(hits.length,4)*1.5;}
    }
    const isBreaking=reasons.length>0;
    const breakingScore=isBreaking?Math.round((score+Math.max(0,1-(now-rep.stamp)/(12*H)))*1000)/1000:0;
    const verdict={isBreaking,breakingScore,breakingReasons:reasons,sourceCount:origins.length,allSources:origins,firstSeen:Math.min(...group.map(f=>f.stamp)),multiplier:isBreaking?Math.min(3,Math.max(1,breakingScore)):1};
    for(const f of group)byRow.set(f.row,verdict);
    if(isBreaking)items.push({...rep.row,...verdict});
  }
  items.sort((a,b)=>b.breakingScore-a.breakingScore||publicationTime(b.publishedAt)-publicationTime(a.publishedAt));
  return {byRow,items:items.slice(0,policy.maxItems)};
}
