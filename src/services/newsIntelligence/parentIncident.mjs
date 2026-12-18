import { isAssertedIncidentScope, isIncidentDateAttachment } from '../../utils/incidentDateScope.js';

// Conservative parent-incident binding. A response report can identify an
// incident, but does not make the response itself the same occurrence.
const facility='(?:(?:coal|underground)\\s+mine|mine|colliery|factory|refinery|warehouse|tunnel|bridge|construction\\s+site)';
const trigger='(?:blast|explosion|collapse|fire|flood|accident)';
const name="[\\p{Lu}][\\p{L}'’-]*(?:[ -][\\p{Lu}][\\p{L}'’-]*){0,2}";
const facilityName=name+'(?:\\s+(?:No\\.?|Number)\\s*\\d+)?';
const facilityCase=facility.replace(/(?<!\\)[a-z]/g,c=>'['+c+c.toUpperCase()+']');
const vague=/\b(?:new|old|state|regional|local|national|central|north|south|east|west|deadly|massive|underground|coal|the)\b/iu;
const action=/\b(?:rescu\p{L}*|search operation|trapped|evacuat\p{L}*)\b/iu;
const accountability=/\b(?:union\p{L}*|investigat\p{L}*|inquir\p{L}*|strict action|demand\p{L}*|probe)\b/iu;
const historical=/\b(?:years? ago|anniversary|retrospective|recalls?|previous disaster|history of)\b/iu;
const clauseBreak=/[;!]|(?<!\bNo|\bJan|\bFeb|\bMar|\bApr|\bJun|\bJul|\bAug|\bSep|\bSept|\bOct|\bNov|\bDec)\.(?=\s)|\b(?:after which|meanwhile|whereas|unlike|compared with|following a separate|another|a different)\b/iu;
const normal=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const family=s=>/blast|explosion/iu.test(s)?'explosion':normal(s);
const siteType=s=>/mine|colliery/iu.test(s)?'mine':normal(s);
function place(x,policy){
 const value=normal(x);return value&&!vague.test(value)&&!policy.nonPlaceWords.some(w=>normal(w)===value)?value:null;
}
// Only an explicit calendar date in the incident-bearing clause is an
// occurrence date. Never infer its year or reuse the article's publish time.
const months='January February March April May June July August September October November December'.split(' ');
const calendar=new RegExp(String.raw`\b(?:on|dated)\s+(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s+(?:morning|afternoon|evening|night))?\s*,?\s*)?(?:(\d{4}-\d{2}-\d{2})|(\d{1,2})\s+(${months.join('|')})[,]?\s+(\d{4})|(${months.join('|')})\s+(\d{1,2})[,]?\s+(\d{4}))\b`,'giu');
const abbreviations='Jan Feb Mar Apr May Jun Jul Aug Sep Sept Oct Nov Dec'.split(' ');
const shortMonth=new RegExp(String.raw`\b(?:on|dated)\s+(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s*,?\s*)?(?:(${abbreviations.join('|')})\.?\s+(\d{1,2})|\b(\d{1,2})\s+(${abbreviations.join('|')})\.?)\s*,?\s+(\d{4})\b`,'giu');
const monthToken=months.concat(abbreviations).join('|');
const partialCalendar=new RegExp(String.raw`\b(?:on|dated)\s+(?:(${monthToken})\.?\s+(\d{1,2})|(\d{1,2})\s+(${monthToken})\.?)(?![\d]|\s*,?\s*\d{4})\b`,'giu');
function monthIndex(value){return months.findIndex(x=>x.toLowerCase().startsWith(value.toLowerCase().slice(0,3)));}
function occurrenceFacts(span,anchorEnd){
 if(!isAssertedIncidentScope(span))return {date:null,monthDay:null};
 const tail=span.slice(anchorEnd).split(clauseBreak,1)[0];
 const admissible=m=>isIncidentDateAttachment(tail.slice(0,m.index));
 const exact=[...Array.from(tail.matchAll(calendar),m=>[m,m[1],m[3]||m[5],m[2]||m[6],m[4]||m[7]]),
  ...Array.from(tail.matchAll(shortMonth),m=>[m,null,m[1]||m[4],m[2]||m[3],m[5]])].flatMap(([m,iso,month,day,year])=>{
  if(!admissible(m))return [];
  const value=iso||`${year}-${String(monthIndex(month)+1).padStart(2,'0')}-${day.padStart(2,'0')}`;
  const date=new Date(value+'T00:00:00Z');
  return !Number.isNaN(+date)&&date.toISOString().slice(0,10)===value?[value]:[];
 });
 const full=[...new Set(exact)];
 const partial=[...new Set([...tail.matchAll(partialCalendar)].filter(admissible).flatMap(m=>{
  const month=monthIndex(m[1]||m[4])+1,day=Number(m[2]||m[3]);
  const key=`${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
  const date=new Date('2000-'+key+'T00:00:00Z');
  return Number.isFinite(+date)&&date.toISOString().slice(5,10)===key?[key]:[];
 }))];
 const dates=new Set([...full.map(x=>x.slice(5)),...partial]);
 return full.length<=1&&dates.size<=1?{date:full[0]??null,monthDay:partial[0]??null}:{date:null,monthDay:null,conflict:true};
}
const bodyScope=scope=>scope.field==='lead'||scope.field==='article';
function incompatibleDates(...scopes){
 const full=scopes.map(s=>s?.occurrenceDate).filter(Boolean);
 const partial=scopes.map(s=>s?.reportedMonthDay).filter(Boolean);
 return scopes.some(s=>s?.dateConflict)||new Set(full).size>1||new Set([...full.map(x=>x.slice(5)),...partial]).size>1;
}
export function parentIncidentMentions(report,policy,{articleSpan=false,allClauses=false}={}){
 const summary=String(report.summary||'');
 // An article witness is an already-bounded span. Scan past adjacent
 // separators and short fragments so a second incident cannot be hidden.
 if(articleSpan&&summary.length>280)return [];
 const pieces=summary.replace(/<[^>]+>/g,' ').split(clauseBreak);
 const clauses=articleSpan||allClauses?pieces.filter(x=>x.trim()):pieces.slice(0,2);
 const spans=[['title',String(report.title||'')],...clauses.map(x=>['lead',x])];
 const result=[];
 // Direct local phrasing or an incident explicitly bound to its named facility.
 const direct=new RegExp('('+name+')\\s+('+facility+')\\s+('+trigger+')\\b','gu');
 const ownerPrefix='(?:'+name+"['’]s\\s+)?";
 const trailingUnit='(?:\\s+(?:No\\.?|Number)\\s*(\\d+))?';
 const bound=new RegExp('\\b('+trigger+')\\s+(?:(?:occurred|took place|was reported)\\s+)?(?:at|inside|in)\\s+(?:the\\s+)?'+ownerPrefix+'('+facilityName+')\\s+('+facilityCase+')\\b'+trailingUnit,'gu');
 // A named site's locality can sit between the physical facility and the
 // incident clause. Only bounded proper-name geography and transparent event
 // adjectives are allowed: no second activity, date, facility, or general gap.
 const localName=String.raw`[\p{Lu}][\p{L}'’-]*(?:[ -][\p{Lu}][\p{L}'’-]*){0,3}`;
 const locality=String.raw`(?:\s+(?:in|near|at|within)\s+${localName}(?:,\s*${localName}){0,2})?`;
 const facilityFirst=new RegExp(
  String.raw`\b(?:at|inside|in)\s+(?:the\s+)?${ownerPrefix}(${facilityName})\s+(${facilityCase})\b${trailingUnit}${locality}[\s,]*(?:after|following)\s+(?:an?\s+|the\s+)?(?:(?:powerful|underground|massive|major|deadly|severe)\s+){0,3}(${trigger})\b(?!\s+(?:(?:which\s+)?(?:occurred|happened|was reported|took place)\s+)?(?:at|in|inside|near|elsewhere)\b)`,'gu');
 const loose=new RegExp('\\b'+trigger+'\\b','iu');
 for(const [field,raw] of spans){
  if(historical.test(raw)||!loose.test(raw)||!isAssertedIncidentScope(raw))continue;
  const span=raw.trim();
  for(const [re,kind] of [[direct,'named-event'],[bound,'event-first'],[facilityFirst,'facility-first']])for(const m of span.matchAll(re)){
   const [phrase,a,b,c,d]=m,rev=kind==='event-first',nameText=rev?b:a,physical=rev?c:b,mechanism=rev?a:kind==='facility-first'?d:c;
   if(kind==='facility-first'&&!action.test(span.slice(0,m.index)))continue;
   const preUnit=nameText.match(/(?:No\.?|Number)\s*(\d+)$/iu)?.[1]||null,postUnit=rev?d:kind==='facility-first'?c:null;
   const unitConflict=Boolean(preUnit&&postUnit&&preUnit!==postUnit);
   const unit=preUnit||postUnit||null;
   const site=place(nameText.split(/['’]s\s+/u).at(-1).replace(/\s+(?:No\.?|Number)\s*\d+$/iu,''),policy);
   if(!site)continue;
   const key=JSON.stringify([site,siteType(physical),family(mechanism)]);
   const {date,monthDay,conflict}=occurrenceFacts(span,m.index+phrase.length);
   const role=accountability.test(span)?'accountability':action.test(span)?'response':'incident-report';
   const prior=result.find(x=>x.key===key&&(!x.unit||!unit||x.unit===unit)&&(!x.occurrenceDate||!date||x.occurrenceDate===date));
   if(prior){
    if(kind!=='named-event'&&field==='lead'&&prior.binding==='named-event')Object.assign(prior,{binding:'explicit-facility',field,span,role});
    if(unit&&(!prior.unit||prior.unit===unit&&field==='lead'))Object.assign(prior,{unit,unitWitness:{field,span,url:report.url}});
    if(unitConflict){prior.unitConflict=true;prior.dateConflict=true;}
    if(incompatibleDates(prior,{occurrenceDate:date,reportedMonthDay:monthDay,dateConflict:conflict}))prior.dateConflict=true;
    if(!prior.reportedMonthDay&&monthDay)prior.reportedMonthDay=monthDay;
    if(!prior.occurrenceDate&&date)Object.assign(prior,{occurrenceDate:date,occurrenceDateWitness:{field,span,url:report.url}});
    continue;
   }
   result.push({key,site,siteType:siteType(physical),phenomenon:family(mechanism),role,field,span,binding:kind==='named-event'?'named-event':'explicit-facility',unit,url:report.url,
    ...(unit?{unitWitness:{field,span,url:report.url}}:{}),...(unitConflict?{unitConflict:true}:{}),...(monthDay?{reportedMonthDay:monthDay}:{}),...(conflict||unitConflict?{dateConflict:true}:{}),...(date?{occurrenceDate:date,occurrenceDateWitness:{field,span,url:report.url}}:{})});
  }
 }
 // More than one incident scope is ambiguous and cannot bridge groups.
 return result;
}
// A named locality and a named facility may refer to one occurrence, not
// all incidents in that locality. Keep links within an evidence neighborhood.
const nestedSite=new RegExp('('+facilityName+')\\s+('+facilityCase+')\\s+(?:in|near|at)\\s+('+name+')','gu');
const facilityThenEvent=new RegExp('('+facilityName+')\\s+('+facilityCase+')\\b[\\s,]*(?:(?:in|near|at)\\s+[^.;]{0,50}(?:following|after)\\s+|where\\s+(?:an?\\s+)?|following\\s+(?:an?\\s+)?)(?:(?:a|powerful|mine|underground)\\s+){0,4}('+trigger+')\\b','gu');
export function incidentSiteAliases(report,policy){
 const own=parentIncidentMentions(report,policy),aliases=[];
 const title=own.filter(x=>x.field==='title');
 const lead=String(report.summary||'').replace(/<[^>]+>/g,' ').trim().slice(0,500);
 if(historical.test(lead)||!isAssertedIncidentScope(lead)||!new RegExp('\\b'+trigger+'\\b','iu').test(lead))return aliases;
 const record=(facilitySpan,siteText,kind,localityText,phenomenon,facts={})=>{
  const site=place(siteText.split(/['’]s\s+/u).at(-1).replace(/\s+(?:No\.?|Number)\s*\d+$/iu,''),policy),locality=place(localityText.split(/['’]s(?:\s+|$)/u)[0],policy);
  if(!site||!locality||site===locality)return;
  const mechanism=[siteType(kind),family(phenomenon)],facilityKey=JSON.stringify([site,...mechanism]),localityKey=JSON.stringify([locality,...mechanism]);
  if(!aliases.some(a=>a.facilityKey===facilityKey&&a.localityKey===localityKey))aliases.push({facilityKey,localityKey,site,locality,span:facilitySpan,field:'title+lead',unit:(siteText.match(/(?:No\.?|Number)\s*(\d+)$/iu)||[])[1]||null,url:report.url,...(facts.date?{occurrenceDate:facts.date}:{}),...(facts.monthDay?{reportedMonthDay:facts.monthDay}:{}),...(facts.conflict?{dateConflict:true}:{})});
 };
 // The exact same report can name its occurrence in the title at locality
 // resolution, then explicitly bind the physical occurrence to a facility.
 if(title.length===1){
  for(const m of lead.matchAll(facilityThenEvent)){
   const [span,site,kind,trigger0]=m;
   if(title[0].phenomenon===family(trigger0)&&title[0].siteType===siteType(kind))record(span,site,kind,title[0].site,trigger0,occurrenceFacts(lead,m.index+span.length));
  }
 }
 // Another source may place the facility directly in the named locality.
 // Lift only an occurrence-bearing single sentence (not the broad article).
 for(const sentence of lead.split(clauseBreak).slice(0,2)){
  const ts=[...new Set((sentence.match(new RegExp('\\b'+trigger+'\\b','giu'))||[]).map(family))];
  if(ts.length!==1)continue;
  const matches=[...sentence.matchAll(nestedSite)];
  if(matches.length===1){const [span,site,kind,locality]=matches[0];
   const scoped=own.filter(m=>m.binding==='explicit-facility'&&m.span===sentence.trim()&&m.phenomenon===ts[0]);
   if(isAssertedIncidentScope(sentence))record(span,site,kind,locality,ts[0],scoped.length===1?{date:scoped[0].occurrenceDate,monthDay:scoped[0].reportedMonthDay,conflict:scoped[0].dateConflict}:{});}
 }
 return aliases.length===1?aliases:[];
}
const localityPattern=/\b(?:near|in|within|at)\s+([\p{Lu}][\p{L}'’-]*(?:[ -][\p{Lu}][\p{L}'’-]*){0,2})(?=\s*,|\s+(?:on|following|after|near|in|within|at)\b|[.!?]|$)/gu;
export function sourceScopeLocalities(span,scope){
 return [...new Set([...String(span??'').matchAll(localityPattern)].map(m=>m[1].normalize('NFKC').toLowerCase()).filter(s=>s!==scope.site&&!s.includes(scope.site+' ')))].sort();
}

// Exact local source agreement is independent of semantic retrieval overlap.
// Distinct publisher versions are evidence, not claims of original reporting.
function independentExactPair(a,b,left,right){
 if(!a||!b||a.sourceGroup==='google_news'||b.sourceGroup==='google_news'||
    a.sourceDistributionType==='aggregator'||b.sourceDistributionType==='aggregator'||
    a.sourceGroup===b.sourceGroup||!a.sourceGroup||!b.sourceGroup||
    normal((a.title??'')+' '+(a.summary??''))===normal((b.title??'')+' '+(b.summary??'')))return false;
 const credit=r=>String(r.wireService??r.wireOrigin??r.sourceOrigin??r.author??'').trim().toLowerCase();
 if(credit(a)&&credit(a)===credit(b))return false;
 if([left,right].some(s=>s.binding!=='explicit-facility'||!bodyScope(s)||!s.unit||!s.occurrenceDate||s.dateConflict||
    !s.occurrenceDateWitness?.span||s.occurrenceDateWitness.span!==s.span||s.unitWitness&&s.unitWitness.span!==s.span))return false;
 const la=sourceScopeLocalities(left.span,left),lb=sourceScopeLocalities(right.span,right);
 return left.key===right.key&&left.unit===right.unit&&left.occurrenceDate===right.occurrenceDate&&la.some(l=>lb.includes(l))&&
    Date.parse(left.occurrenceDate+'T00:00:00Z')<=Math.min(a.publishedAt,b.publishedAt);
}
export function sourceLocalParentIncidentLinks({reports,candidates,frames,baseLinks=[],mentionPolicy}){
 const by=new Map(reports.map(r=>[r.url,r]));
 const pairs=new Set(baseLinks.map(l=>JSON.stringify([l.leftId,l.rightId].sort())));
 const links=[];
 const aliasIndex=new Map(mentionPolicy?reports.map(r=>[r.url,frames.get(r.url)?.multiEvent?[]:incidentSiteAliases(r,mentionPolicy)]):[]);
 const sorted=[...candidates].sort((a,b)=>a.id.localeCompare(b.id));
 for(const [i,a] of sorted.entries())for(const b of sorted.slice(i+1)){
  const x=frames.get(a.anchorUrl),y=frames.get(b.anchorUrl);
  if(x?.multiEvent||y?.multiEvent||!x?.parentIncidents?.length||!y?.parentIncidents?.length||
     incompatibleDates(...x.parentIncidents)||incompatibleDates(...y.parentIncidents))continue;
  let [left]=x.parentIncidents,[right]=y.parentIncidents;
  const ar=by.get(a.anchorUrl),br=by.get(b.anchorUrl);
  if(!ar?.sourceGroup||!br?.sourceGroup||ar.sourceGroup===br.sourceGroup)continue;
  const delta=Math.abs(ar.publishedAt-br.publishedAt);
  if(!Number.isFinite(delta)||delta>48*3600000)continue;
  const bs=new Set(b.memberUrls),corroborating=[...new Set(a.memberUrls.filter(u=>bs.has(u)&&frames.get(u)?.parentIncidents?.length===1&&frames.get(u).parentIncidents[0].key===left.key&&u!==a.anchorUrl&&u!==b.anchorUrl&&by.get(u)?.sourceGroup&&by.get(u).sourceGroup!==ar.sourceGroup&&by.get(u)?.sourceGroup!==br.sourceGroup))].sort();
  const sourceOverlap=[...new Set(a.memberUrls.filter(u=>bs.has(u)))].sort();
  const scoped=(frame)=>frame.parentIncidents.length===1 ? frame.parentIncidents :
    frame.parentIncidents.length===2 && frame.parentIncidents[0].phenomenon===frame.parentIncidents[1].phenomenon &&
    frame.parentIncidents[0].siteType===frame.parentIncidents[1].siteType &&
    !frame.parentIncidents.some(scope=>/\b(?:another|separate|different|unrelated)\b/iu.test(scope.span)) ?
      frame.parentIncidents.filter(scope=>scope.field==='lead') : [];
  function facilityWitnesses(candidate,scope){
   if(!bodyScope(scope))return [];
   const anchor=by.get(candidate.anchorUrl);
   const found=[...new Set(candidate.memberUrls)].flatMap(u=>{
    const r=by.get(u),frame=frames.get(u);
    if(!r?.sourceGroup||r.sourceGroup===anchor.sourceGroup||frame?.multiEvent||
       !Number.isFinite(r.publishedAt)||Math.abs(r.publishedAt-anchor.publishedAt)>48*3600000)return [];
    return (frame?.parentIncidents?.length?scoped(frame):[]).filter(m=>m.key===scope.key&&m.binding==='explicit-facility').map(m=>({...m,sourceGroup:r.sourceGroup}));
   });
   const units=new Set([scope.unit,...found.map(w=>w.unit)].filter(Boolean));
   return units.size<=1&&new Set(found.map(w=>w.sourceGroup)).size>=2?found:[];
  }
  const qualified=[];
  for(const l of scoped(x))for(const r of scoped(y)){
   const proof=sourceOverlap.flatMap(u=>aliasIndex.get(u)||[]).filter(s=>s.facilityKey===l.key&&s.localityKey===r.key||s.facilityKey===r.key&&s.localityKey===l.key);
   let authority='shared-locality-witnesses',facilityProof=[];
   if(new Set(proof.map(s=>by.get(s.url)?.sourceGroup).filter(Boolean)).size<2){
    for(const [local,localScope,named,namedScope] of [[a,l,b,r],[b,r,a,l]]){
     const support=[...new Set(local.memberUrls)].flatMap(u=>aliasIndex.get(u)||[]).filter(s=>s.localityKey===localScope.key&&s.facilityKey===namedScope.key);
     const facility=facilityWitnesses(named,namedScope);
     if(facility.length&&new Set(support.map(s=>by.get(s.url)?.sourceGroup).filter(Boolean)).size>=2){
      proof.splice(0,proof.length,...support);authority='independent-facility-confirmation';facilityProof=facility;break;
     }
    }
   }
   const publishers=new Set(proof.map(s=>by.get(s.url)?.sourceGroup).filter(Boolean));
   if(l.key!==r.key&&publishers.size>=2&&new Set(proof.map(s=>s.unit).filter(Boolean)).size<=1&&proof.every(s=>s.facilityKey===proof[0].facilityKey&&s.localityKey===proof[0].localityKey))qualified.push({l,r,proof,authority,facilityProof});
  }
  const aliasProof=qualified.length===1;
  const matchingAliases=aliasProof?qualified[0].proof:[];
  let authority=aliasProof?qualified[0].authority:'direct-parent',facilityProof=aliasProof?qualified[0].facilityProof:[];
  if(aliasProof)({l:left,r:right}=qualified[0]);
  else {
   const l=scoped(x),r=scoped(y);
   if(l.length!==1||r.length!==1||l[0].key!==r[0].key||l[0].unit&&r[0].unit&&l[0].unit!==r[0].unit||incompatibleDates(l[0],r[0]))continue;
   [left]=l;[right]=r;
   if(bodyScope(left)&&bodyScope(right)&&sourceOverlap.length>=2){
    const aProof=facilityWitnesses(a,left),bProof=facilityWitnesses(b,right);
    const units=new Set([left.unit,right.unit,...aProof.map(w=>w.unit),...bProof.map(w=>w.unit)].filter(Boolean));
    if(aProof.length&&bProof.length&&units.size<=1){facilityProof=[...aProof,...bProof];authority='independent-facility-confirmation';}
   }
   if((x.parentIncidents.length!==1||y.parentIncidents.length!==1)&&!facilityProof.length)continue;
  }
  if(incompatibleDates(left,right,...facilityProof,...matchingAliases))continue;
  const direct=pairs.has(JSON.stringify([a.id,b.id]));
  const exact=x.parentIncidents.length===1&&y.parentIncidents.length===1&&independentExactPair(ar,br,left,right);
  if(exact)authority='independent-dated-unit-locality';
  if(!direct&&!corroborating.length&&!aliasProof&&!facilityProof.length&&!exact)continue;
  links.push({leftId:a.id,rightId:b.id,evidence:{kind:'source-local-parent-incident',left,right,directGraphAgreement:direct,corroborating,aliases:matchingAliases,authority,facilityProof,limitation:'Parent identity only; preserves response, inquiry and impact as separate occurrences.'}});
 }
 return links;
}
export function verifiedEpisodeAnchors(episode,links){
 const pairs=new Map(links.map(e=>[JSON.stringify([e.leftId,e.rightId].sort()),e.evidence]));
 const ids=episode.candidateIds;
 const evidenceFor=group=>group.flatMap((i,k)=>group.slice(k+1).map(j=>pairs.get(JSON.stringify([ids[i],ids[j]].sort()))));
 const reconcile=(group,i)=>{
  const evidence=evidenceFor([...group,i]);
  return evidence.every(Boolean)&&!incompatibleDates(...evidence.flatMap(e=>[e.left,e.right,...(e.aliases??[]),...(e.facilityProof??[])]));
 };
 // Deterministic maximal complete subgroups, not connected-component merges.
 const groups=[];
 for(let i=0;i<ids.length;i++){
  const group=groups.find(g=>reconcile(g,i));
  if(group)group.push(i);else groups.push([i]);
 }
 return groups.filter(g=>g.length>1).map(g=>g.map(i=>episode.anchorUrls[i]));
}


// A title-only report may join a frozen parent core; it must never authorise
// the next attachment. Use the archived/current classifier's reciprocal direct
// relation plus two independently published direct site witnesses common to
// the title-only report and its precise, already-qualified neighbour.
export function attachUnboundIncidentReports({episode,groups,reports,candidates,frames,specialistLinks=[],cannotLinks=[]}){
 if(!groups.length||!specialistLinks.length)return {groups,attachments:[]};
 const by=new Map(reports.map(r=>[r.url,r])), cs=new Map(candidates.map(c=>[c.anchorUrl,c]));
 const psets=new Map(candidates.map(c=>[c.id,new Set(c.memberUrls)]));
 const forbidden=new Set(cannotLinks.map(x=>JSON.stringify([x.leftId,x.rightId].sort())));
 const types=new Set(['same-story','same-occurrence']);
 const direct=new Set(specialistLinks.filter(l=>types.has(l.evidence?.forward?.type)&&types.has(l.evidence?.reverse?.type)&&l.evidence.forward.evidence?.length&&l.evidence.reverse.evidence?.length).map(l=>JSON.stringify([l.leftId,l.rightId].sort())));
 const frozen=groups.map(g=>[...g]),next=groups.map(g=>[...g]),taken=new Set(groups.flat()),attachments=[];
 const generic=(r)=>{
  const title=r.title||'';
  if(!title||historical.test(title)||/\b(?:another|separate|different|second|third)\b/iu.test(title))return null;
  const f=[...new Set((title.match(new RegExp(facility,'giu'))||[]).map(siteType))], p=[...new Set((title.match(new RegExp(trigger,'giu'))||[]).map(family))];
  return f.length===1&&p.length===1?{type:f[0],phenomenon:p[0]}:null;
 };
 for(const url of episode.anchorUrls){
  if(taken.has(url))continue;
  const frame=frames.get(url),row=cs.get(url),r=by.get(url),sense=r&&generic(r); 
  if(!row||!r?.sourceGroup||frame?.multiEvent||frame?.parentIncidents?.length||!sense||!Number.isFinite(r.publishedAt))continue;
  const options=[];
  for(const [i,g] of frozen.entries()){
   if(g.some(v=>forbidden.has(JSON.stringify([row.id,cs.get(v).id].sort()))))continue;
   const proofs=[];
   for(const v of g){
    const neighbour=cs.get(v),n=by.get(v),nf=frames.get(v);
    if(!n?.sourceGroup||r.sourceGroup===n.sourceGroup||!Number.isFinite(n.publishedAt)||
       !direct.has(JSON.stringify([row.id,neighbour.id].sort())))continue;
    const known=(nf?.parentIncidents||[]).filter(s=>bodyScope(s)&&s.phenomenon===sense.phenomenon&&s.siteType===sense.type);
    if(known.length!==1)continue;
    const [site]=known;
    const shared=[...psets.get(row.id)].filter(u=>psets.get(neighbour.id).has(u)).sort();
    const witnesses=[],other=new Set(),units=new Set([site.unit].filter(Boolean));
    for(const u of shared){
     const rf=frames.get(u),rr=by.get(u);
     if(!rr?.sourceGroup||[r.sourceGroup,n.sourceGroup].includes(rr.sourceGroup)||rf?.multiEvent||
       !Number.isFinite(rr.publishedAt)||Math.abs(rr.publishedAt-r.publishedAt)>48*3600000||
       Math.abs(rr.publishedAt-n.publishedAt)>48*3600000)continue;
     for(const s of rf?.parentIncidents||[]){
      if(s.binding!=='explicit-facility'||s.phenomenon!==sense.phenomenon||s.siteType!==sense.type)continue;
      if(s.key!==site.key){other.add(s.key);continue;}
      if(s.unit)units.add(s.unit);
      witnesses.push({...s,sourceGroup:rr.sourceGroup});
     }
    }
    if(!other.size&&units.size<=1&&!incompatibleDates(site,...witnesses)&&new Set(witnesses.map(x=>x.sourceGroup)).size>=2)proofs.push({parent:site,key:site.key,directAnchor:v,witnesses});
   }
   if(proofs.length&&new Set(proofs.map(x=>x.key)).size===1)options.push({i,proof:proofs[0]});
  }
  if(options.length!==1)continue;
  const [{i,proof}]=options;
  next[i].push(url);
  attachments.push({kind:'reciprocal-title-only-parent-attachment',url,...proof,limitation:'Attached report cannot provide witness or authority for any other attachment.'});
 }
 return {groups:next,attachments};
}


// Reconcile a wholly witnessed locality core with a larger facility core.
// Membership is frozen for the pass: neither merged cores nor later title-only
// attachments can underwrite another reconciliation.
export function coalesceIncidentCores({episode,groups,links,cannotLinks=[]}){
 if(groups.length<2)return {groups,reconciliations:[]};
 const ids=new Map(episode.anchorUrls.map((u,i)=>[u,episode.candidateIds[i]]));
 const pair=(u,v)=>JSON.stringify([u,v].sort());
 const byPair=new Map(links.map(l=>[pair(l.leftId,l.rightId),l]));
 const forbidden=new Set(cannotLinks.map(l=>pair(l.leftId,l.rightId)));
 const named=(link)=>{
  const e=link?.evidence;
  if(!e||e.kind!=='source-local-parent-incident'||incompatibleDates(e.left,e.right,...(e.aliases??[]),...(e.facilityProof??[])))return [];
  const out=new Map();
  for(const w of e.aliases||[]){
   if(!out.has(w.facilityKey))out.set(w.facilityKey,{units:new Set(),dates:new Set(),partial:new Set()});
   if(w.unit)out.get(w.facilityKey).units.add(w.unit);
   if(w.occurrenceDate)out.get(w.facilityKey).dates.add(w.occurrenceDate);
  }
  if(e.authority==='independent-facility-confirmation'&&e.facilityProof?.length){
   const keys=new Set(e.facilityProof.map(w=>w.key));
   if(keys.size===1){
    const [key]=keys;if(!out.has(key))out.set(key,{units:new Set(),dates:new Set(),partial:new Set()});
    for(const w of e.facilityProof){
     if(w.unit)out.get(key).units.add(w.unit);
     if(w.occurrenceDate)out.get(key).dates.add(w.occurrenceDate);
    }
   }
  }
  for(const s of [e.left,e.right,...(e.facilityProof??[]),...(e.aliases??[])])if(s){
   if(s.unit&&out.has(s.key))out.get(s.key).units.add(s.unit);
   // In this link a qualified alias already binds both scopes.
   if(s.occurrenceDate)for(const v of out.values())v.dates.add(s.occurrenceDate);
   if(s.reportedMonthDay)for(const v of out.values())v.partial.add(s.reportedMonthDay);
  }
  return [...out].map(([key,v])=>({key,units:[...v.units],dates:[...v.dates],partial:[...v.partial]}));
 };
 const choices=new Map(),frozen=groups.map(g=>[...g]);
 for(const [i,small] of frozen.entries()){
  const targets=[];
  for(const [j,large] of frozen.entries()){
   if(i===j||large.length<=small.length||small.some(u=>large.some(v=>forbidden.has(pair(ids.get(u),ids.get(v))))))continue;
   const witnesses=[];
   for(const u of small){
    const maps=new Map();
    for(const v of large){
     const link=byPair.get(pair(ids.get(u),ids.get(v)));
     for(const identity of named(link)){
      if(!maps.has(identity.key))maps.set(identity.key,[]);
      maps.get(identity.key).push({from:u,to:v,link,units:identity.units,dates:identity.dates,partial:identity.partial});
     }
    }
    witnesses.push(new Map([...maps].filter(([,xs])=>xs.length>=2)));
   }
   if(!witnesses.length)continue;
   const common=[...witnesses[0].keys()].filter(key=>witnesses.every(m=>m.has(key)));
   if(common.length!==1)continue;
   const [facilityKey]=common,proof=witnesses.flatMap(x=>x.get(facilityKey));
   const units=[...new Set(proof.flatMap(x=>x.units))];
   const dates=[...new Set(proof.flatMap(x=>x.dates))];
   const days=new Set([...dates.map(x=>x.slice(5)),...proof.flatMap(x=>x.partial)]);
   if(units.length>1||dates.length>1||days.size>1)continue;
   targets.push({i,j,facilityKey,units,dates,days:[...days],proof});
  }
  if(targets.length===1)choices.set(i,targets[0]);
 }
 const merged=new Map(),dropped=new Set(),reconciliations=[];
 for(const [i,c] of choices){
  if(choices.has(c.j))continue;
  const prior=merged.get(c.j);
  if(prior&&(prior.facilityKey!==c.facilityKey||new Set([...prior.units,...c.units]).size>1||new Set([...prior.dates,...c.dates]).size>1||new Set([...prior.days,...c.days]).size>1||
    frozen[i].some(u=>prior.anchors.some(v=>forbidden.has(pair(ids.get(u),ids.get(v)))))))continue;
  merged.set(c.j,{facilityKey:c.facilityKey,units:[...new Set([...(prior?.units||[]),...c.units])],dates:[...new Set([...(prior?.dates||[]),...c.dates])],days:[...new Set([...(prior?.days||[]),...c.days])],anchors:[...(prior?.anchors||[]),...frozen[i]]});
  dropped.add(i);reconciliations.push({kind:'source-witnessed-facility-core-reconciliation',from:frozen[i],into:frozen[c.j],facilityKey:c.facilityKey,proof:c.proof,limitation:'Frozen parent cores only; a common facility is not proof of the same individual occurrence.'});
 }
 return {groups:frozen.filter((_,i)=>!dropped.has(i)).map(g=>[...g,...(merged.get(frozen.indexOf(g))?.anchors||[])]),reconciliations};
}
