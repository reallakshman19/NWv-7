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
const compareText=(a,b)=>a<b?-1:a>b?1:0;
const normalize=v=>lower(v).replace(/[^\p{L}\p{N}_\s]/gu,' ').replace(/\s+/gu,' ').trim();
const words=v=>normalize(v).split(' ').filter(w=>w.length>2&&!stopwords.has(w));
const text=row=>str(row?.title||row?.headline)+' '+str(row?.summary||row?.description);
const escape=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
const lexicon=policy.severityTerms.map(term=>{
  const word=term.trim(), suffix=['casualt','evacuat','assassinat'].includes(word)?'\\w*':'(?:s|es|ed|ing)?';
  return [word,regex('\\b'+escape(word)+suffix+'\\b'),policy.contextualTerms[word]?regex(policy.contextualTerms[word]):null];
});
export function publicationTime(value){
  if(typeof value!=='number'&&typeof value!=='string')return 0;
  const raw=String(value).trim();
  if(typeof value==='number'||/^\d+(?:\.\d+)?$/.test(raw)){
    const n=Number(raw);
    return Number.isFinite(n)&&n>0?Math.trunc(n<10000000000?n*1000:n):0;
  }
  // Explicit-zone ISO timestamps only: no host-local date interpretation.
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.exec(raw);
  if(!match)return 0;
  const [,y,m,d,h,min,sec]=match.map(Number);
  if(y<1||m<1||m>12||d<1||d>new Date(Date.UTC(y<100?y+400:y,m,0)).getUTCDate()||h>23||min>59||sec>59)return 0;
  const stamp=Date.parse(raw);
  return Number.isFinite(stamp)&&stamp>0?stamp:0;
}
export function freshPublication(row,now){
  const confidence=lower(row?.timestampConfidence||row?.publishedAtConfidence);
  const provenances=[row?.publishedAtSource,row?.timestampSource].map(v=>lower(v).replace(/-/g,'_'));
  const confidences=[confidence,lower(row?.publishedAtConfidence),lower(row?.timestampConfidence)];
  const stamp=publicationTime(row?.publishedAt);
  if(confidences.some(v=>policy.lowConfidence.includes(v))||provenances.some(v=>policy.invalidProvenance.includes(v)))return false;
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
  const origins=new Set(),copies=[],urls=new Set();
  // Credited wire copies establish the origin before uncredited republications;
  // inferred publishers must never shadow a stronger credit on the same report.
  const ranked=rows.map(row=>({row,credit:explicitWireOrigin(row),origin:reportingOrigin(row)}))
    .sort((a,b)=>Number(Boolean(b.credit))-Number(Boolean(a.credit))||Number(Boolean(b.origin))-Number(Boolean(a.origin))
      ||compareText(a.origin,b.origin)||compareText(newsUrl(a.row),newsUrl(b.row)));
  for(const {row,origin} of ranked){
    const url=newsUrl(row),copy=normalize(row?.summary||row?.description);
    if(url&&urls.has(url))continue;
    const tokens=copy.split(' '),shingles=new Set(tokens.slice(0,-2).map((_,i)=>tokens.slice(i,i+3).join(' ')));
    if(tokens.length>=12&&copies.some(other=>intersection(shingles,other).length/Math.max(shingles.size,other.size,1)>=0.8))continue;
    if(url)urls.add(url);
    if(tokens.length>=12)copies.push(shingles);
    if(origin)origins.add(origin);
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
 const context=common.filter(x=>!generic.has(x));
 const exact=intersection(a.names,b.names).some(anchor=>context.every(token=>!anchor.split(' ').includes(token)));
 return context.length>=2&&fatal.test(a.body)&&fatal.test(b.body)&&(exact||
   (context.length>=3&&intersection(namesA,namesB).length>0));
}
function features(row){
  const body=text(row);
  return {row,stamp:publicationTime(row?.publishedAt),title:normalize(row?.title||row?.headline),tokens:new Set(words(row?.title||row?.headline).map(w=>policy.eventAliases[w]||w)),
    names:new Set((body.match(/\b[A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}\b/g)||[]).map(lower).filter(x=>!excluded.has(x))),body};
}
function matches(a,b){
  const span=Math.abs(a.stamp-b.stamp);
  if(span>policy.namedFatalMaxAgeMs)return false;
  for(const k of ['eventDate','eventStartAt','city'])if(a.row[k]&&b.row[k]&&a.row[k]!==b.row[k])return false;
  const common=intersection(a.tokens,b.tokens);
  if(common.length<2)return false;
  const related=sharesNamedFatalEvent(a,b,common)||(span<=policy.velocityWindowMs&&(
    (common.length>=policy.minSharedTokens&&common.length/Math.max(1,a.tokens.size+b.tokens.size-common.length)>=policy.minSimilarity)||
    (intersection(a.names,b.names).length>0&&((common.filter(x=>!generic.has(x)).length>=2&&fatal.test(a.body)&&fatal.test(b.body))||
      (common.filter(x=>!generic.has(x)).length>=4&&incident.test(a.body)&&incident.test(b.body))))));
  // URL/occurrence conflict detection is authoritative, but irrelevant pairs
  // do not need URL normalization or the general identity classifier.
  return related&&!newsIdentityConflict(a.row,b.row);
}
export function sameBreakingEvent(a,b){return matches(features(a),features(b));}
// The caller owns one immutable processing pass. Do not retain old articles
// or their pair decisions after an edition is replaced.
export function createBreakingEventComparator(){
  const memo=new WeakMap();
  const prepared=row=>{let value=memo.get(row);if(!value){value=features(row);memo.set(row,value);}return value;};
  return (a,b)=>matches(prepared(a),prepared(b));
}
const empty=()=>({isBreaking:false,breakingScore:0,breakingReasons:[],sourceCount:0,allSources:[],multiplier:1});
// Prepare immutable evidence once, then compute clock-dependent scores separately.
function prepareBreakingRows(rows,now){
  const ordered=rows.filter(row=>row&&freshPublication(row,now)).map(features).sort((a,b)=>b.stamp-a.stamp||compareText(a.title,b.title)||compareText(lower(a.row.sourceGroup),lower(b.row.sourceGroup))||compareText(newsUrl(a.row),newsUrl(b.row))||compareText(str(a.row.id),str(b.row.id)));
  const clusters=[];
  for(const feature of ordered){
    // Newest-first complete link; stop comparing inactive time windows.
    const cluster=clusters.find(group=>group[0].stamp-feature.stamp<=policy.namedFatalMaxAgeMs&&group.every(other=>matches(other,feature)));
    if(cluster)cluster.push(feature);else clusters.push([feature]);
  }
  const prepared=[];
  for(const group of clusters){
    // Eligibility comes from actual event reporting, not the latest follow-up.
    const evidence=group.filter(f=>!retrospective.test(f.body)&&!nonEventHeadline.test(str(f.row?.title||f.row?.headline))&&!entertainment.test(f.body));
    if(!evidence.length)continue;
    const rep=evidence[0],origins=independentReportingOrigins(evidence.map(x=>x.row));
    const reasons=[];let score=0;
    if(origins.length>=policy.minSources&&rep.stamp-evidence.at(-1).stamp<=policy.velocityWindowMs){reasons.push('multi_source_velocity');score+=Math.min(origins.length,5);}
    const hitCount=Math.max(...evidence.map(f=>breakingSeverityHits(f.body).length));
    if(hitCount){reasons.push('severity_lexicon');score+=Math.min(hitCount,4)*1.5;}
    prepared.push({evidence,rep,origins,reasons,score});
  }
  return prepared;
}
function materializeBreakingRows(rows,prepared,now){
  const items=[],byRow=new Map(rows.map(row=>[row,empty()]));
  for(const {evidence,rep,origins,reasons,score} of prepared){
    const isBreaking=reasons.length>0;
    const breakingScore=isBreaking?Math.round((score+Math.max(0,1-(now-rep.stamp)/(12*H)))*1000)/1000:0;
    const verdict={isBreaking,breakingScore,breakingReasons:[...reasons],sourceCount:origins.length,allSources:[...origins],firstSeen:evidence.at(-1).stamp,multiplier:isBreaking?Math.min(3,Math.max(1,breakingScore)):1};
    for(const f of evidence)byRow.set(f.row,verdict);
    if(isBreaking)items.push({...rep.row,publishedAt:rep.stamp,...verdict,
      newsEvidenceRows:evidence.slice(0,16).map(({row})=>{
        const {newsEvidenceRows:_evidence,topFeedEvidenceRows:_topEvidence,...report}=row;
        return report;
      })});
  }
  items.sort((a,b)=>b.breakingScore-a.breakingScore||publicationTime(b.publishedAt)-publicationTime(a.publishedAt));
  return {byRow,items:items.slice(0,policy.maxItems)};
}

export function evaluateBreakingRows(rows=[],now=Date.now()){
  return materializeBreakingRows(rows,prepareBreakingRows(rows,now),now);
}
// Only explicitly immutable reading-pool callers use this cache. Rebuild on
// actual admission/expiry boundaries or backwards time, not arbitrary TTL.
export function createBreakingRowProjection(rows=[]){
  let prepared=null,observedAt=-Infinity,nextFuture=Infinity,validThrough=Infinity;
  return (now=Date.now())=>{
    if(!prepared||now<observedAt||now>=nextFuture||now>validThrough){
      prepared=prepareBreakingRows(rows,now);
      observedAt=now;nextFuture=Infinity;validThrough=Infinity;
      for(const row of rows){
        const stamp=publicationTime(row?.publishedAt);
        if(stamp>now)nextFuture=Math.min(nextFuture,stamp);
        else if(stamp>0&&stamp+policy.maxAgeMs>=now)validThrough=Math.min(validThrough,stamp+policy.maxAgeMs);
      }
    }
    // Fresh verdict objects prevent a consumer from changing cached evidence.
    return materializeBreakingRows(rows,prepared,now);
  };
}
