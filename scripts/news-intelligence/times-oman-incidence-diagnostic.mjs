// Read-only evidence prototype. Never used to attach a ranked report.
// A publisher display minute is not a declared revision or a historic hash.
import {createHash} from 'node:crypto';
import {JSDOM} from 'jsdom';
import {parseSourcePublicationClock,recomputePastWeekdayDate} from '../../src/utils/sourcePublicationClock.js';
import {isAssertedIncidentScope} from '../../src/utils/incidentDateScope.js';

const hash=x=>createHash('sha256').update(x).digest('hex');
const tidy=s=>String(s??'').normalize('NFKC').replace(/\s+/gu,' ').trim();
const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const months='January February March April May June July August September October November December'.split(' ');
const dateStem='(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)';
const word="[\\p{Lu}][\\p{L}’'-]+";
const facility=`(${word}) No\\.?\\s+(\\d{1,4}) (?:(?:coal|underground) )?mine`;
const textGuard=p=>isAssertedIncidentScope(p)&&!/\b(?:another|separate|different|historical|anniversary|if|hypothetical|would|might|previous disaster)\b/iu.test(p);
const spaced=new RegExp('^'+dateStem+' (\\d{1,2})/([A-Za-z]+)/(\\d{4}) (\\d{1,2}):([0-5]\\d) (AM|PM)$','u');
const first=new RegExp('^('+word+'):\\s+[^!?;]{1,220}\\bfollowing (?:a|an) (?:major )?(?:blast|explosion) at (?:a|the) (?:underground )?coal mine on '+dateStem+'(?: (?:morning|afternoon|evening|night))?[.]?$','u');
const next=new RegExp('^Rescue teams have been [^.!?;]{1,170} of the '+facility+' in the [^.!?;]{1,45}? city of ('+word+')[.]$','u');
const one=new RegExp('^The (?:explosion|blast) (?:struck|hit) the '+facility+' in the '+word+' area near ('+word+') on '+dateStem+'(?: (?:morning|afternoon|evening|night))?(?=[,.]|$)','u');
const recovery=new RegExp('^Earlier, [^.!?;]{1,80}\\b(?:recovered|located), one on '+dateStem+'\\b','u');
function route(raw,allowMetaHost=false){
 try {
  const u=new URL(raw);
  const host=allowMetaHost?['timesofoman.com','m.timesofoman.com']:['timesofoman.com'];
  const m=u.pathname.match(/^\/{1,2}article\/(\d+)-([a-z0-9-]+)\/?$/u);
  return u.protocol==='https:'&&host.includes(u.hostname)&&!u.username&&!u.password&&!u.port&&!u.search&&m
   ? {id:m[1],slug:m[2],host:u.hostname}:null;
 }catch{return null;}
}
export function parseOmanDisplayMinute(input){
 const m=tidy(input).match(spaced);if(!m)return null;
 const [,dayOfWeek,d,month,y,h,min,meridian]=m;
 const monthNo=months.indexOf(month)+1;
 let hour=Number(h);
 if(!monthNo||hour>23||hour===0||hour>=13&&meridian==='AM')return null;
 if(hour===12&&meridian==='AM')hour=0;
 if(hour<12&&hour>0&&meridian==='PM')hour+=12;
 const stamp=`${y}-${String(monthNo).padStart(2,'0')}-${d.padStart(2,'0')}T${String(hour).padStart(2,'0')}:${min}:00+04:00`;
 const clock=parseSourcePublicationClock(stamp);
 if(!clock||weekdays[new Date(clock.localDate+'T00:00:00Z').getUTCDay()]!==dayOfWeek)return null;
 return clock;
}
export function exactTimesOmanScope({html,url,archivedUrl,archiveFeedAt,observedAt,cutoff,authority=[]}){
 const direct=route(url),archive=route(archivedUrl);
 if(!direct||!archive||direct.id!==archive.id||direct.slug!==archive.slug)return {status:'wrong-publisher-item'};
 if(!Number.isSafeInteger(observedAt)||observedAt<=cutoff||!Number.isSafeInteger(archiveFeedAt)||archiveFeedAt>cutoff)
  return {status:'invalid-observation-window'};
 const dom=new JSDOM(html);
 try{
  const d=dom.window.document, canonical=route(d.querySelector('link[rel~="canonical"]')?.href,true);
  const graph=route(d.querySelector('meta[property="og:url"]')?.content,true);
  if(!canonical||!graph||[canonical,graph].some(x=>x.id!==direct.id||x.slug!==direct.slug)||
   canonical.host!==graph.host)return {status:'conflicting-publisher-item'};
  const article=[...d.querySelectorAll('.post-details')];
  if(article.length!==1)return {status:'ambiguous-article-body'};
  const frame=article[0].parentElement?.parentElement;
  const clocks=[...frame?.querySelectorAll('span.text-muted')??[]].map(e=>parseOmanDisplayMinute(e.textContent)).filter(Boolean);
  if(clocks.length!==1)return {status:'missing-unique-display-clock'};
  const [clock]=clocks;
  if(Math.floor(clock.epochMs/60_000)!==Math.floor(archiveFeedAt/60_000))return {status:'display-minute-does-not-match'};
  const ps=[...article[0].querySelectorAll('p')].map(e=>tidy(e.textContent)).filter(Boolean).slice(0,24);
  const candidates=[],recoveryMentions=[],statusMentions=[];
  const bind=(site,unit,locality,weekday,kind,indices)=>{
   const occurrenceDate=recomputePastWeekdayDate(clock,'on '+weekday);
   if(occurrenceDate)candidates.push({facilityId:'coal-mine:'+locality.toLowerCase()+':'+site.toLowerCase(),
    unitId:'no-'+unit,occurrenceDate,incidentType:'explosion',kind,paragraphs:indices.map(i=>i+1),
    scopeSha256:indices.map(i=>hash(ps[i]))});
  };
  for(const [i,p] of ps.entries()){
   if(!textGuard(p))continue;
   const follows=p.match(first),response=textGuard(ps[i+1]??'')&&ps[i+1]?.match(next);
   if(i<3&&follows&&response&&follows[1]===response[3])
    bind(response[1],response[2],response[3],follows[2],'adjacent-event-and-rescue-facility',[i,i+1]);
   const explicit=p.match(one);
   if(explicit)bind(explicit[1],explicit[2],explicit[3],explicit[4],'direct-incident-clause',[i]);
   const recovered=p.match(recovery);
   if(recovered){
    recoveryMentions.push({role:'recovery',weekday:recovered[1],sourceScopeSha256:hash(p),paragraph:i+1,promotedToIncidentDate:false});
   }
   const status=p.match(/\bclimbed to \d+ on (Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/u);
   if(status)statusMentions.push({role:'status-change',weekday:status[1],sourceScopeSha256:hash(p),paragraph:i+1,promotedToIncidentDate:false});
  }
  const scopes=new Set(candidates.map(c=>[c.facilityId,c.unitId,c.occurrenceDate,c.incidentType].join('|')));
  const [scope]=candidates;
  const authorityMatches=scopes.size===1?authority.filter(a=>a.verified===true&&a.verifiedAt<=observedAt&&
   ['facilityId','unitId','occurrenceDate','incidentType'].every(k=>a[k]===scope[k])):[];
  return {status:scopes.size>1?'competing-incident-scopes':authorityMatches.length===1?'prospective-scope-corroborated':
   scope?'incident-scope-without-unique-authority':'no-dated-incident-scope',
   articleId:direct.id,capturedRouteHost:direct.host,declaredCanonicalHost:canonical.host,
   displayEpochMinuteStart:new Date(clock.epochMs).toISOString(),archiveFeedAt:new Date(archiveFeedAt).toISOString(),
   observedAt:new Date(observedAt).toISOString(),pageSha256:hash(html),
   historicalRevisionVerified:false,structuredClockAvailable:false,canAffectRanking:false,independentAuthorityVotes:0,
   candidates,recoveryMentions,statusMentions};
 }finally{dom.window.close();}
}
